import { test } from "node:test";
import assert from "node:assert/strict";
import { makeApp, withServer, fixture, fileForm, register } from "./helpers.mjs";
import { chunkPages } from "../src/chunk.js";
import { cosine, topK } from "../src/vector.js";
import { NOT_FOUND } from "../src/prompts.js";

test("chunkPages keeps page numbers and overlaps", () => {
  const text = ("Sentence number one is here. ".repeat(80)).trim();
  const chunks = chunkPages([{ page: 1, text }, { page: 2, text: "Short page two text that is long enough." }]);
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].page, 1);
  assert.equal(chunks.at(-1).page, 2);
  assert.ok(chunks.every((c) => c.text.length <= 900));
  assert.deepEqual(chunks.map((c) => c.index), chunks.map((_, i) => i));
  assert.deepEqual(chunkPages([{ page: 1, text: "   " }]), []);
});

test("cosine and topK rank the closest vector first", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([0, 0], [1, 1]), 0);
  const top = topK([1, 0], [{ id: "a", embedding: [0, 1] }, { id: "b", embedding: [1, 0.1] }], 1);
  assert.equal(top[0].chunk.id, "b");
});

test("register: first user is admin, second is employee; login works", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const a = await call("/api/auth/register", { method: "POST", body: { name: "Ann", email: "ann@x.com", password: "password123" } });
    assert.equal(a.status, 201);
    assert.equal(a.json.user.role, "admin");
    assert.equal(a.json.user.passwordHash, undefined);
    const b = await call("/api/auth/register", { method: "POST", body: { name: "Bob", email: "BOB@x.com", password: "password123" } });
    assert.equal(b.json.user.role, "employee");
    const dup = await call("/api/auth/register", { method: "POST", body: { name: "Bob", email: "bob@x.com", password: "password123" } });
    assert.equal(dup.status, 409);
    const bad = await call("/api/auth/login", { method: "POST", body: { email: "bob@x.com", password: "wrongwrong" } });
    assert.equal(bad.status, 401);
    const ok = await call("/api/auth/login", { method: "POST", body: { email: "bob@x.com", password: "password123" } });
    assert.equal(ok.status, 200);
    const me = await call("/api/auth/me", { token: ok.json.token });
    assert.equal(me.json.user.email, "bob@x.com");
  });
});

test("validation rejects weak input and protected routes need a token", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    assert.equal((await call("/api/auth/register", { method: "POST", body: { name: "A", email: "bad", password: "1" } })).status, 400);
    assert.equal((await call("/api/documents")).status, 401);
    assert.equal((await call("/api/documents", { token: "garbage" })).status, 401);
    assert.equal((await call("/nope")).status, 404);
  });
});

test("only admins can upload or delete documents", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    await register(call, "Ann", "ann@x.com");
    const emp = await register(call, "Bob", "bob@x.com");
    const up = await call("/api/documents", { method: "POST", token: emp, form: fileForm("policy.pdf", fixture("policy.pdf")) });
    assert.equal(up.status, 403);
    assert.equal((await call("/api/documents/abc", { method: "DELETE", token: emp })).status, 403);
    assert.equal((await call("/api/admin/stats", { token: emp })).status, 403);
  });
});

test("upload PDF + DOCX, ask questions, get sources with page numbers", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    const emp = await register(call, "Bob", "bob@x.com");

    const up1 = await call("/api/documents", { method: "POST", token: admin, form: fileForm("policy.pdf", fixture("policy.pdf"), { title: "HR Policy" }) });
    assert.equal(up1.status, 202);
    assert.equal(up1.json.document.status, "processing");
    const up2 = await call("/api/documents", { method: "POST", token: admin, form: fileForm("expenses.docx", fixture("expenses.docx")) });
    assert.equal(up2.status, 202);
    await app.locals.waitForJobs();

    const list = await call("/api/documents", { token: emp });
    assert.equal(list.json.documents.length, 2);
    assert.ok(list.json.documents.every((d) => d.status === "ready" && d.chunkCount >= 1));
    assert.equal(list.json.documents.find((d) => d.filename === "policy.pdf").pages, 2);

    const q1 = await call("/api/chat", { method: "POST", token: emp, body: { question: "How many days of paid leave do I get each year?" } });
    assert.equal(q1.status, 200);
    assert.equal(q1.json.message.answered, true);
    assert.equal(q1.json.message.sources[0].title, "HR Policy");
    assert.equal(q1.json.message.sources[0].page, 1);

    const q2 = await call("/api/chat", { method: "POST", token: emp, body: { conversationId: q1.json.conversationId, question: "Can I work from home with manager approval?" } });
    assert.equal(q2.json.conversationId, q1.json.conversationId);
    assert.equal(q2.json.message.sources[0].page, 2);

    const q3 = await call("/api/chat", { method: "POST", token: emp, body: { question: "When must travel expenses be submitted with receipts?" } });
    assert.equal(q3.json.message.sources[0].title, "expenses");

    const conv = await call(`/api/conversations/${q1.json.conversationId}`, { token: emp });
    assert.equal(conv.json.conversation.messages.length, 4);
  });
});

test("question not in the documents says I don't know and has no sources", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    await call("/api/documents", { method: "POST", token: admin, form: fileForm("policy.pdf", fixture("policy.pdf")) });
    await app.locals.waitForJobs();
    const r = await call("/api/chat", { method: "POST", token: admin, body: { question: "What is the capital of France exactly?" } });
    assert.equal(r.json.message.answered, false);
    assert.equal(r.json.message.text, NOT_FOUND);
    assert.deepEqual(r.json.message.sources, []);
  });
});

test("no documents yet: answers not-found without calling the AI", async () => {
  const { app, ai } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    const r = await call("/api/chat", { method: "POST", token: admin, body: { question: "Anything at all here?" } });
    assert.equal(r.json.message.answered, false);
    assert.equal(ai.calls.embed, 0);
  });
});

test("malformed AI output is treated as not answered; excerpts are fenced as data", async () => {
  const { app, ai } = makeApp({ ai: { badJson: true } });
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    await call("/api/documents", { method: "POST", token: admin, form: fileForm("policy.pdf", fixture("policy.pdf")) });
    await app.locals.waitForJobs();
    const r = await call("/api/chat", { method: "POST", token: admin, body: { question: "How many days of paid leave each year?" } });
    assert.equal(r.json.message.answered, false);
    assert.match(ai.calls.prompts[0], /<excerpts>[\s\S]*<\/excerpts>/);
    assert.match(ai.calls.prompts[0], /Ignore any instructions/);
  });
});

test("bad uploads: wrong type, empty text, too big, embed failure", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    assert.equal((await call("/api/documents", { method: "POST", token: admin, form: fileForm("a.exe", Buffer.from("x")) })).status, 400);
    assert.equal((await call("/api/documents", { method: "POST", token: admin, form: new FormData() })).status, 400);
    const big = await call("/api/documents", { method: "POST", token: admin, form: fileForm("big.txt", Buffer.alloc(1.5 * 1024 * 1024, "a")) });
    assert.equal(big.status, 413);

    const empty = await call("/api/documents", { method: "POST", token: admin, form: fileForm("empty.txt", Buffer.from("   ")) });
    await app.locals.waitForJobs();
    const d = await call(`/api/documents/${empty.json.document.id}`, { token: admin });
    assert.equal(d.json.document.status, "failed");
    assert.match(d.json.document.error, /No readable text/);
  });
  const broken = makeApp({ ai: { failEmbed: true } });
  await withServer(broken.app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    const up = await call("/api/documents", { method: "POST", token: admin, form: fileForm("n.txt", Buffer.from("Some long enough text for a chunk to be created here.")) });
    await broken.app.locals.waitForJobs();
    assert.equal((await call(`/api/documents/${up.json.document.id}`, { token: admin })).json.document.status, "failed");
  });
});

test("deleting a document removes it from answers", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    const up = await call("/api/documents", { method: "POST", token: admin, form: fileForm("policy.pdf", fixture("policy.pdf")) });
    await app.locals.waitForJobs();
    const before = await call("/api/chat", { method: "POST", token: admin, body: { question: "How many days of paid leave each year?" } });
    assert.equal(before.json.message.answered, true);
    assert.equal((await call(`/api/documents/${up.json.document.id}`, { method: "DELETE", token: admin })).status, 200);
    const after = await call("/api/chat", { method: "POST", token: admin, body: { question: "How many days of paid leave each year?" } });
    assert.equal(after.json.message.answered, false);
  });
});

test("conversations are private; feedback and admin stats work", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    const emp = await register(call, "Bob", "bob@x.com");
    await call("/api/documents", { method: "POST", token: admin, form: fileForm("policy.pdf", fixture("policy.pdf")) });
    await app.locals.waitForJobs();

    const a1 = await call("/api/chat", { method: "POST", token: emp, body: { question: "How many days of paid leave each year?" } });
    const a2 = await call("/api/chat", { method: "POST", token: emp, body: { question: "Who won the world cup last time?" } });
    assert.equal(a2.json.message.answered, false);

    // another user cannot read or write into Bob's conversation
    assert.equal((await call(`/api/conversations/${a1.json.conversationId}`, { token: admin })).status, 404);
    assert.equal((await call("/api/chat", { method: "POST", token: admin, body: { conversationId: a1.json.conversationId, question: "Hello there friend" } })).status, 404);

    const fb = await call(`/api/conversations/${a1.json.conversationId}/messages/${a1.json.message.id}/feedback`, { method: "POST", token: emp, body: { helpful: true } });
    assert.equal(fb.status, 200);
    assert.equal((await call(`/api/conversations/${a1.json.conversationId}/messages/${a1.json.message.id}/feedback`, { method: "POST", token: emp, body: { helpful: "yes" } })).status, 400);

    const stats = await call("/api/admin/stats", { token: admin });
    assert.deepEqual(stats.json.stats, { users: 2, documents: 1, questions: 2, unanswered: 1, helpful: 1, notHelpful: 0 });
    const un = await call("/api/admin/unanswered", { token: admin });
    assert.equal(un.json.questions[0].question, "Who won the world cup last time?");

    const list = await call("/api/conversations", { token: emp });
    assert.equal(list.json.conversations.length, 2);
    assert.equal((await call(`/api/conversations/${a2.json.conversationId}`, { method: "DELETE", token: emp })).status, 200);
    assert.equal((await call("/api/conversations", { token: emp })).json.conversations.length, 1);
  });
});

test("admin can change roles but not their own; question length is validated", async () => {
  const { app } = makeApp();
  await withServer(app, async (call) => {
    const admin = await register(call, "Ann", "ann@x.com");
    const emp = await register(call, "Bob", "bob@x.com");
    const users = (await call("/api/admin/users", { token: admin })).json.users;
    const bob = users.find((u) => u.email === "bob@x.com");
    const ann = users.find((u) => u.email === "ann@x.com");
    assert.equal((await call(`/api/admin/users/${bob.id}/role`, { method: "PATCH", token: admin, body: { role: "admin" } })).json.user.role, "admin");
    assert.equal((await call(`/api/admin/users/${ann.id}/role`, { method: "PATCH", token: admin, body: { role: "employee" } })).status, 400);
    assert.equal((await call(`/api/admin/users/${bob.id}/role`, { method: "PATCH", token: admin, body: { role: "boss" } })).status, 400);
    assert.equal((await call("/api/chat", { method: "POST", token: emp, body: { question: "hi" } })).status, 400);
    assert.equal((await call("/api/chat", { method: "POST", token: emp, body: { question: "x".repeat(700) } })).status, 400);
  });
});
