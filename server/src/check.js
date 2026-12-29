// Run with: npm run check   (tests your Gemini key for embeddings + chat)
import { loadConfig } from "./config.js";
import { createAi } from "./ai.js";

const cfg = loadConfig();
const ai = createAi({ apiKey: cfg.geminiKey, chatModel: cfg.chatModel, embedModel: cfg.embedModel });
try {
  const [v] = await ai.embed(["hello world"]);
  console.log("Embeddings OK. Vector length:", v.length);
  const out = await ai.generateJson('Reply with JSON only: {"ok": true}');
  console.log("Chat OK:", JSON.stringify(out));
  console.log("\nAll good. Your Gemini key works for this project.");
} catch (e) {
  console.error("\nCheck failed:", e.message);
  process.exit(1);
}
