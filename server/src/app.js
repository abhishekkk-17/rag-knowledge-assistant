import express from "express";
import cors from "cors";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { UserError } from "./errors.js";
import { authMiddleware, requireAdmin, hashPassword, checkPassword, signToken, publicUser } from "./auth.js";
import { validateRegister, validateLogin, validateQuestion } from "./validate.js";
import { extractPages, fileKind } from "./extract.js";
import { chunkPages } from "./chunk.js";
import { answerQuestion } from "./rag.js";

const MAX_CHUNKS_PER_DOC = 400;

/**
 * createApp({ store, ai, config }) -> express app
 * app.locals.waitForJobs() resolves when background document processing is done (used by tests).
 */
export function createApp({ store, ai, config }) {
  if (!config.jwtSecret) throw new Error("JWT_SECRET is missing");
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({ origin: config.clientUrl }));
  app.use(express.json({ limit: "100kb" }));

  const jobs = new Set();
  app.locals.waitForJobs = () => Promise.allSettled([...jobs]);

  // chunk cache so we do not re-read every vector for every question
  let chunkCache = null;
  const invalidate = () => { chunkCache = null; };
  const getChunks = async () => (chunkCache ??= await store.searchableChunks());

  const auth = authMiddleware({ store, secret: config.jwtSecret });
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again later." } });
  const askLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 100, keyGenerator: (req) => req.user?.id || req.ip, standardHeaders: true, legacyHeaders: false, message: { error: "Hourly question limit reached. Try again later." } });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 } });

  app.get("/", (_req, res) => res.json({ ok: true, name: "RAG Knowledge Assistant API" }));

  /* ---------- auth ---------- */
  app.post("/api/auth/register", authLimiter, async (req, res, next) => {
    try {
      const { name, email, password } = validateRegister(req.body);
      if (await store.findUserByEmail(email)) throw new UserError("An account with this email already exists.", 409);
      const role = (await store.countUsers()) === 0 ? "admin" : "employee"; // first account becomes admin
      const user = await store.createUser({ name, email, passwordHash: await hashPassword(password), role });
      res.status(201).json({ token: signToken(user, config.jwtSecret), user: publicUser(user) });
    } catch (e) { next(e); }
  });

  app.post("/api/auth/login", authLimiter, async (req, res, next) => {
    try {
      const { email, password } = validateLogin(req.body);
      const user = await store.findUserByEmail(email);
      if (!user || !(await checkPassword(password, user.passwordHash))) throw new UserError("Wrong email or password.", 401);
      res.json({ token: signToken(user, config.jwtSecret), user: publicUser(user) });
    } catch (e) { next(e); }
  });

  app.get("/api/auth/me", auth, (req, res) => res.json({ user: publicUser(req.user) }));

  /* ---------- documents ---------- */
  const docView = (d) => ({ id: d.id, title: d.title, filename: d.filename, size: d.size, status: d.status, chunkCount: d.chunkCount, pages: d.pages, error: d.error, createdAt: d.createdAt });

  app.get("/api/documents", auth, async (_req, res, next) => {
    try { res.json({ documents: (await store.listDocuments()).map(docView) }); } catch (e) { next(e); }
  });

  app.get("/api/documents/:id", auth, async (req, res, next) => {
    try {
      const d = await store.getDocument(req.params.id);
      if (!d) throw new UserError("Document not found.", 404);
      res.json({ document: docView(d) });
    } catch (e) { next(e); }
  });

  app.post("/api/documents", auth, requireAdmin, upload.single("file"), async (req, res, next) => {
    try {
      const file = req.file;
      if (!file) throw new UserError("Please choose a file to upload.");
      if (!fileKind(file.originalname)) throw new UserError("Only PDF, DOCX, TXT and MD files are supported.");
      const title = String(req.body?.title || "").trim().slice(0, 120) || file.originalname.replace(/\.[^.]+$/, "");
      const doc = await store.createDocument({ title, filename: file.originalname, size: file.size, status: "processing", uploadedBy: req.user.id, pages: 0 });

      const job = (async () => {
        try {
          const pages = await extractPages(file.buffer, file.originalname);
          const pieces = chunkPages(pages).slice(0, MAX_CHUNKS_PER_DOC);
          if (!pieces.length) throw new UserError("No readable text was found in this file. Scanned PDFs are not supported.");
          const vectors = await ai.embed(pieces.map((p) => p.text), "RETRIEVAL_DOCUMENT");
          await store.insertChunks(pieces.map((p, i) => ({ documentId: doc.id, title, page: p.page, index: p.index, text: p.text, embedding: vectors[i] })));
          await store.updateDocument(doc.id, { status: "ready", chunkCount: pieces.length, pages: pages.length });
        } catch (err) {
          console.error("[upload] failed:", err.message);
          await store.updateDocument(doc.id, { status: "failed", error: err instanceof UserError ? err.message : "Could not process this file." });
        } finally { invalidate(); }
      })();
      jobs.add(job);
      job.finally(() => jobs.delete(job));

      res.status(202).json({ document: docView(doc) });
    } catch (e) { next(e); }
  });

  app.delete("/api/documents/:id", auth, requireAdmin, async (req, res, next) => {
    try {
      const ok = await store.deleteDocument(req.params.id);
      invalidate();
      if (!ok) throw new UserError("Document not found.", 404);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  /* ---------- chat ---------- */
  app.post("/api/chat", auth, askLimiter, async (req, res, next) => {
    try {
      const question = validateQuestion(req.body);
      let conv;
      if (req.body.conversationId) {
        conv = await store.getConversation(req.body.conversationId);
        if (!conv || conv.userId !== req.user.id) throw new UserError("Conversation not found.", 404);
      } else {
        conv = await store.createConversation(req.user.id, question.slice(0, 60));
      }
      const history = (conv.messages || []).slice(-4).map((m) => ({ role: m.role, text: m.text.slice(0, 400) }));

      const result = await answerQuestion({ ai, question, chunks: await getChunks(), history, k: config.topK, minScore: config.minScore });

      await store.addMessage(conv.id, { role: "user", text: question });
      const message = await store.addMessage(conv.id, { role: "assistant", text: result.answer, answered: result.answered, sources: result.sources, helpful: null });
      res.json({ conversationId: conv.id, message });
    } catch (e) { next(e); }
  });

  app.get("/api/conversations", auth, async (req, res, next) => {
    try { res.json({ conversations: await store.listConversations(req.user.id) }); } catch (e) { next(e); }
  });

  app.get("/api/conversations/:id", auth, async (req, res, next) => {
    try {
      const c = await store.getConversation(req.params.id);
      if (!c || c.userId !== req.user.id) throw new UserError("Conversation not found.", 404);
      res.json({ conversation: { id: c.id, title: c.title, messages: c.messages } });
    } catch (e) { next(e); }
  });

  app.delete("/api/conversations/:id", auth, async (req, res, next) => {
    try {
      if (!(await store.deleteConversation(req.params.id, req.user.id))) throw new UserError("Conversation not found.", 404);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  app.post("/api/conversations/:id/messages/:messageId/feedback", auth, async (req, res, next) => {
    try {
      const c = await store.getConversation(req.params.id);
      if (!c || c.userId !== req.user.id) throw new UserError("Conversation not found.", 404);
      if (typeof req.body?.helpful !== "boolean") throw new UserError("Send helpful as true or false.");
      if (!(await store.setFeedback(c.id, req.params.messageId, req.body.helpful))) throw new UserError("Message not found.", 404);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  /* ---------- admin ---------- */
  app.get("/api/admin/stats", auth, requireAdmin, async (_req, res, next) => {
    try { res.json({ stats: await store.stats() }); } catch (e) { next(e); }
  });

  app.get("/api/admin/unanswered", auth, requireAdmin, async (_req, res, next) => {
    try { res.json({ questions: await store.unansweredQuestions() }); } catch (e) { next(e); }
  });

  app.get("/api/admin/users", auth, requireAdmin, async (_req, res, next) => {
    try { res.json({ users: (await store.listUsers()).map(publicUser) }); } catch (e) { next(e); }
  });

  app.patch("/api/admin/users/:id/role", auth, requireAdmin, async (req, res, next) => {
    try {
      const role = req.body?.role;
      if (!["admin", "employee"].includes(role)) throw new UserError("Role must be admin or employee.");
      if (req.params.id === req.user.id) throw new UserError("You cannot change your own role.");
      const u = await store.setUserRole(req.params.id, role);
      if (!u) throw new UserError("User not found.", 404);
      res.json({ user: publicUser(u) });
    } catch (e) { next(e); }
  });

  /* ---------- errors ---------- */
  app.use((req, _res, next) => next(new UserError("Not found.", 404)));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
    if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: `File is too large. Maximum is ${config.maxUploadMb} MB.` });
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON." });
    console.error("[server]", err);
    res.status(500).json({ error: "Something went wrong on the server." });
  });

  return app;
}
