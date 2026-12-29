import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { createAi } from "./ai.js";
import { createMongoStore } from "./store/mongo.js";

const config = loadConfig();
const missing = ["mongoUri", "jwtSecret", "geminiKey"].filter((k) => !config[k]);
if (missing.length) {
  console.error(`Missing settings in .env: ${missing.map((k) => ({ mongoUri: "MONGODB_URI", jwtSecret: "JWT_SECRET", geminiKey: "GEMINI_API_KEY" }[k])).join(", ")}`);
  process.exit(1);
}

const store = await createMongoStore(config.mongoUri, config.dbName);
const ai = createAi({ apiKey: config.geminiKey, chatModel: config.chatModel, embedModel: config.embedModel });
const app = createApp({ store, ai, config });

app.listen(config.port, () => console.log(`RAG Assistant API running on port ${config.port}`));
