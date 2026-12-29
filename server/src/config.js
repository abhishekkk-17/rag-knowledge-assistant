import "dotenv/config";

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 5004,
    clientUrl: (env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, ""),
    mongoUri: env.MONGODB_URI || "",
    dbName: env.DB_NAME || "rag_assistant",
    jwtSecret: env.JWT_SECRET || "",
    geminiKey: env.GEMINI_API_KEY || "",
    chatModel: env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    embedModel: env.EMBED_MODEL || "gemini-embedding-001",
    topK: Number(env.TOP_K) || 5,
    minScore: env.MIN_SCORE !== undefined ? Number(env.MIN_SCORE) : 0.3,
    maxUploadMb: Number(env.MAX_UPLOAD_MB) || 10,
  };
}
