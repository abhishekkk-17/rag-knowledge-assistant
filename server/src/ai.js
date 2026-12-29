import { GoogleGenAI } from "@google/genai";
import { UserError } from "./errors.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 30000;

function withTimeout(promise, ms) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(Object.assign(new Error("timeout"), { timedOut: true })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

function statusOf(err) {
  return err?.status ?? err?.code ?? err?.error?.code ?? 0;
}

function mapFatal(err) {
  const s = statusOf(err);
  if (s === 429) return new UserError("The AI service is rate-limited right now. Please try again in a minute.", 429);
  if (s === 401 || s === 403) return new UserError("The AI service rejected the API key. Check GEMINI_API_KEY on the server.", 502);
  return null;
}

/** Retry helper shared by chat and embeddings. models: fallback list. */
async function callWithRetry(label, models, run) {
  let lastErr;
  for (const model of models) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await withTimeout(run(model), REQUEST_TIMEOUT_MS);
      } catch (err) {
        lastErr = err;
        console.error(`[gemini] ${label} model=${model} attempt=${attempt} status=${statusOf(err)} timedOut=${!!err.timedOut} message=${String(err.message).slice(0, 160)}`);
        const fatal = mapFatal(err);
        if (fatal) throw fatal;
        if (statusOf(err) === 404 || err.timedOut) break; // try next model
        if (attempt < MAX_ATTEMPTS) await sleep(attempt * 2500);
      }
    }
  }
  console.error("[gemini] giving up:", lastErr?.message);
  throw new UserError("The AI service is very busy right now. Please try again in a minute.", 503);
}

export function createAi({ apiKey, chatModel, embedModel }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");
  const client = new GoogleGenAI({ apiKey });
  const chatModels = [...new Set([chatModel, "gemini-3.5-flash-lite", "gemini-3.5-flash"])];
  const embedModels = [...new Set([embedModel, "gemini-embedding-001"])];

  return {
    /** texts -> array of vectors (same order) */
    async embed(texts, taskType = "RETRIEVAL_DOCUMENT") {
      const vectors = [];
      for (let i = 0; i < texts.length; i += 20) {
        const batch = texts.slice(i, i + 20);
        const res = await callWithRetry("embed", embedModels, (model) =>
          client.models.embedContent({
            model,
            contents: batch,
            config: { taskType, outputDimensionality: 768 },
          })
        );
        const got = res.embeddings || [];
        if (got.length !== batch.length) throw new UserError("The AI service returned an unexpected embedding result.", 502);
        for (const e of got) vectors.push(e.values);
      }
      return vectors;
    },

    /** prompt -> parsed JSON object */
    async generateJson(prompt) {
      const res = await callWithRetry("chat", chatModels, (model) =>
        client.models.generateContent({
          model,
          contents: prompt,
          config: { responseMimeType: "application/json", temperature: 0.2 },
        })
      );
      const raw = (res.text || "").replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
      try {
        return JSON.parse(raw);
      } catch {
        throw new UserError("The AI returned an unreadable answer. Please ask again.", 502);
      }
    },
  };
}
