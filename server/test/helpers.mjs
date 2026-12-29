import { readFileSync } from "node:fs";
import { createApp } from "../src/app.js";
import { createMemoryStore } from "../src/store/memory.js";

const DIM = 256;
const words = (t) => t.toLowerCase().match(/[a-z0-9]+/g) || [];
const STOP = new Set(["the", "a", "an", "is", "are", "of", "to", "in", "how", "many", "what", "do", "i", "can", "my", "for", "and", "per", "each", "up", "with"]);

function hashVec(text) {
  const v = new Array(DIM).fill(0);
  for (const w of words(text)) {
    if (STOP.has(w)) continue;
    let h = 0;
    for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) % DIM;
    v[h] += 1;
  }
  return v;
}

/** Fake AI: bag-of-words embeddings, and an "answerer" that reads the prompt. */
export function fakeAi({ failEmbed = false, badJson = false } = {}) {
  const calls = { embed: 0, generate: 0, prompts: [] };
  return {
    calls,
    async embed(texts) {
      calls.embed++;
      if (failEmbed) throw new Error("embed down");
      return texts.map(hashVec);
    },
    async generateJson(prompt) {
      calls.generate++;
      calls.prompts.push(prompt);
      if (badJson) return { nonsense: true };
      const q = prompt.slice(prompt.lastIndexOf("<question>") + 10, prompt.lastIndexOf("</question>")).trim();
      const excerpts = [...prompt.slice(prompt.lastIndexOf("<excerpts>") + 10, prompt.lastIndexOf("</excerpts>")).matchAll(/\[(\d+)\] \([^)]*\)\n([\s\S]*?)(?=\n\n\[\d+\]|$)/g)];
      const qw = words(q).filter((w) => !STOP.has(w));
      let best = null;
      for (const m of excerpts) {
        const overlap = qw.filter((w) => words(m[2]).includes(w)).length;
        if (overlap >= 2 && (!best || overlap > best.overlap)) best = { n: Number(m[1]), text: m[2], overlap };
      }
      if (!best) return { answered: false, answer: "x", used: [] };
      return { answered: true, answer: "From the docs: " + best.text.slice(0, 80), used: [best.n] };
    },
  };
}

export function makeApp(opts = {}) {
  const store = createMemoryStore();
  const ai = fakeAi(opts.ai);
  const config = { jwtSecret: "test-secret", clientUrl: "http://localhost:5173", topK: 5, minScore: 0.1, maxUploadMb: 1, ...opts.config };
  const app = createApp({ store, ai, config });
  return { app, store, ai };
}

export async function withServer(app, fn) {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { method = "GET", token, body, form } = {}) => {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(base + path, { method, headers, body: payload });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, json };
  };
  try { return await fn(call); } finally { server.close(); }
}

export const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

export function fileForm(name, buffer, extra = {}) {
  const f = new FormData();
  f.append("file", new Blob([buffer]), name);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
}

export async function register(call, name, email) {
  const r = await call("/api/auth/register", { method: "POST", body: { name, email, password: "password123" } });
  return r.json.token;
}
