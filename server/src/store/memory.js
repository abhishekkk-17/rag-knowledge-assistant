import { randomUUID } from "node:crypto";

/** In-memory store. Used by tests; same interface as the Mongo store. */
export function createMemoryStore() {
  const users = [], docs = [], chunks = [], convs = [];
  const now = () => new Date().toISOString();

  return {
    async countUsers() { return users.length; },
    async createUser(u) { const user = { id: randomUUID(), createdAt: now(), ...u }; users.push(user); return user; },
    async findUserByEmail(email) { return users.find((u) => u.email === email) || null; },
    async findUserById(id) { return users.find((u) => u.id === id) || null; },
    async listUsers() { return [...users]; },
    async setUserRole(id, role) { const u = users.find((x) => x.id === id); if (u) u.role = role; return u || null; },

    async createDocument(d) { const doc = { id: randomUUID(), createdAt: now(), chunkCount: 0, error: "", ...d }; docs.push(doc); return doc; },
    async updateDocument(id, patch) { const d = docs.find((x) => x.id === id); if (d) Object.assign(d, patch); return d || null; },
    async getDocument(id) { return docs.find((x) => x.id === id) || null; },
    async listDocuments() { return [...docs].reverse(); },
    async deleteDocument(id) {
      const i = docs.findIndex((x) => x.id === id);
      if (i < 0) return false;
      docs.splice(i, 1);
      for (let j = chunks.length - 1; j >= 0; j--) if (chunks[j].documentId === id) chunks.splice(j, 1);
      return true;
    },

    async insertChunks(list) { chunks.push(...list.map((c) => ({ id: randomUUID(), ...c }))); },
    /** chunks that belong to documents that are ready */
    async searchableChunks() {
      const ready = new Set(docs.filter((d) => d.status === "ready").map((d) => d.id));
      return chunks.filter((c) => ready.has(c.documentId));
    },

    async createConversation(userId, title) {
      const c = { id: randomUUID(), userId, title, createdAt: now(), updatedAt: now(), messages: [] };
      convs.push(c);
      return c;
    },
    async getConversation(id) { return convs.find((c) => c.id === id) || null; },
    async listConversations(userId) {
      return convs.filter((c) => c.userId === userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }));
    },
    async deleteConversation(id, userId) {
      const i = convs.findIndex((c) => c.id === id && c.userId === userId);
      if (i < 0) return false;
      convs.splice(i, 1);
      return true;
    },
    async addMessage(convId, msg) {
      const c = convs.find((x) => x.id === convId);
      if (!c) return null;
      const m = { id: randomUUID(), createdAt: now(), ...msg };
      c.messages.push(m);
      c.updatedAt = now();
      return m;
    },
    async setFeedback(convId, msgId, helpful) {
      const m = convs.find((c) => c.id === convId)?.messages.find((x) => x.id === msgId);
      if (!m) return false;
      m.helpful = helpful;
      return true;
    },

    async stats() {
      const msgs = convs.flatMap((c) => c.messages);
      const assistant = msgs.filter((m) => m.role === "assistant");
      return {
        users: users.length,
        documents: docs.filter((d) => d.status === "ready").length,
        questions: msgs.filter((m) => m.role === "user").length,
        unanswered: assistant.filter((m) => m.answered === false).length,
        helpful: assistant.filter((m) => m.helpful === true).length,
        notHelpful: assistant.filter((m) => m.helpful === false).length,
      };
    },
    async unansweredQuestions(limit = 50) {
      const out = [];
      for (const c of convs) {
        c.messages.forEach((m, i) => {
          if (m.role === "assistant" && m.answered === false) {
            const q = c.messages[i - 1];
            if (q) out.push({ question: q.text, askedAt: q.createdAt });
          }
        });
      }
      return out.sort((a, b) => b.askedAt.localeCompare(a.askedAt)).slice(0, limit);
    },
  };
}
