import { MongoClient, ObjectId } from "mongodb";

const oid = (id) => { try { return new ObjectId(String(id)); } catch { return null; } };
const toApi = (d) => (d ? { ...d, id: String(d._id), _id: undefined } : null);

/** MongoDB store. Same interface as the memory store. */
export async function createMongoStore(uri, dbName) {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  const users = db.collection("users");
  const docs = db.collection("documents");
  const chunks = db.collection("chunks");
  const convs = db.collection("conversations");

  await users.createIndex({ email: 1 }, { unique: true });
  await chunks.createIndex({ documentId: 1 });
  await convs.createIndex({ userId: 1, updatedAt: -1 });

  const now = () => new Date().toISOString();

  return {
    async close() { await client.close(); },

    async countUsers() { return users.countDocuments(); },
    async createUser(u) {
      const doc = { ...u, createdAt: now() };
      const r = await users.insertOne(doc);
      return toApi({ ...doc, _id: r.insertedId });
    },
    async findUserByEmail(email) { return toApi(await users.findOne({ email })); },
    async findUserById(id) { const _id = oid(id); return _id ? toApi(await users.findOne({ _id })) : null; },
    async listUsers() { return (await users.find().sort({ createdAt: -1 }).toArray()).map(toApi); },
    async setUserRole(id, role) {
      const _id = oid(id);
      if (!_id) return null;
      await users.updateOne({ _id }, { $set: { role } });
      return toApi(await users.findOne({ _id }));
    },

    async createDocument(d) {
      const doc = { chunkCount: 0, error: "", ...d, createdAt: now() };
      const r = await docs.insertOne(doc);
      return toApi({ ...doc, _id: r.insertedId });
    },
    async updateDocument(id, patch) {
      const _id = oid(id);
      if (!_id) return null;
      await docs.updateOne({ _id }, { $set: patch });
      return toApi(await docs.findOne({ _id }));
    },
    async getDocument(id) { const _id = oid(id); return _id ? toApi(await docs.findOne({ _id })) : null; },
    async listDocuments() { return (await docs.find().sort({ createdAt: -1 }).toArray()).map(toApi); },
    async deleteDocument(id) {
      const _id = oid(id);
      if (!_id) return false;
      const r = await docs.deleteOne({ _id });
      await chunks.deleteMany({ documentId: String(id) });
      return r.deletedCount > 0;
    },

    async insertChunks(list) { if (list.length) await chunks.insertMany(list.map((c) => ({ ...c }))); },
    async searchableChunks() {
      const ready = await docs.find({ status: "ready" }).project({ _id: 1 }).toArray();
      const ids = ready.map((d) => String(d._id));
      return (await chunks.find({ documentId: { $in: ids } }).toArray()).map(toApi);
    },

    async createConversation(userId, title) {
      const doc = { userId, title, createdAt: now(), updatedAt: now(), messages: [] };
      const r = await convs.insertOne(doc);
      return toApi({ ...doc, _id: r.insertedId });
    },
    async getConversation(id) { const _id = oid(id); return _id ? toApi(await convs.findOne({ _id })) : null; },
    async listConversations(userId) {
      const list = await convs.find({ userId }).sort({ updatedAt: -1 }).project({ title: 1, updatedAt: 1 }).toArray();
      return list.map((c) => ({ id: String(c._id), title: c.title, updatedAt: c.updatedAt }));
    },
    async deleteConversation(id, userId) {
      const _id = oid(id);
      if (!_id) return false;
      const r = await convs.deleteOne({ _id, userId });
      return r.deletedCount > 0;
    },
    async addMessage(convId, msg) {
      const _id = oid(convId);
      if (!_id) return null;
      const m = { id: new ObjectId().toString(), createdAt: now(), ...msg };
      const r = await convs.updateOne({ _id }, { $push: { messages: m }, $set: { updatedAt: now() } });
      return r.matchedCount ? m : null;
    },
    async setFeedback(convId, msgId, helpful) {
      const _id = oid(convId);
      if (!_id) return false;
      const r = await convs.updateOne({ _id, "messages.id": msgId }, { $set: { "messages.$.helpful": helpful } });
      return r.matchedCount > 0;
    },

    async stats() {
      const [userCount, docCount] = await Promise.all([users.countDocuments(), docs.countDocuments({ status: "ready" })]);
      const agg = await convs.aggregate([
        { $unwind: "$messages" },
        { $group: {
          _id: null,
          questions: { $sum: { $cond: [{ $eq: ["$messages.role", "user"] }, 1, 0] } },
          unanswered: { $sum: { $cond: [{ $and: [{ $eq: ["$messages.role", "assistant"] }, { $eq: ["$messages.answered", false] }] }, 1, 0] } },
          helpful: { $sum: { $cond: [{ $eq: ["$messages.helpful", true] }, 1, 0] } },
          notHelpful: { $sum: { $cond: [{ $eq: ["$messages.helpful", false] }, 1, 0] } },
        } },
      ]).toArray();
      const a = agg[0] || {};
      return { users: userCount, documents: docCount, questions: a.questions || 0, unanswered: a.unanswered || 0, helpful: a.helpful || 0, notHelpful: a.notHelpful || 0 };
    },
    async unansweredQuestions(limit = 50) {
      const all = await convs.find({ "messages.answered": false }).project({ messages: 1 }).toArray();
      const out = [];
      for (const c of all) {
        c.messages.forEach((m, i) => {
          if (m.role === "assistant" && m.answered === false && c.messages[i - 1]) {
            out.push({ question: c.messages[i - 1].text, askedAt: c.messages[i - 1].createdAt });
          }
        });
      }
      return out.sort((a, b) => b.askedAt.localeCompare(a.askedAt)).slice(0, limit);
    },
  };
}
