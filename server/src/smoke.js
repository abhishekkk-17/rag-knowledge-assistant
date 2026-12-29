// Run with: npm run smoke   (server must be running in another terminal)
// Registers (or logs in), uploads a small sample document, asks 2 questions, then deletes the sample.
import readline from "node:readline/promises";
import { loadConfig } from "./config.js";

const base = `http://localhost:${loadConfig().port}`;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const name = (await rl.question("Your name: ")).trim() || "Admin";
const email = (await rl.question("Your email: ")).trim().toLowerCase();
const password = await rl.question("Choose / enter your password (min 8 chars): ");
rl.close();

const api = async (path, { method = "GET", token, body, form } = {}) => {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  if (body) headers["content-type"] = "application/json";
  const res = await fetch(base + path, { method, headers, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${json.error || ""}`);
  return json;
};

let auth;
try { auth = await api("/api/auth/register", { method: "POST", body: { name, email, password } }); console.log("1. Account created."); }
catch { auth = await api("/api/auth/login", { method: "POST", body: { email, password } }); console.log("1. Logged in."); }
const token = auth.token;
console.log("   Role:", auth.user.role);
if (auth.user.role !== "admin") { console.log("   You are not an admin, so the upload step will be skipped."); }

let docId;
if (auth.user.role === "admin") {
  const text = "Sample Leave Policy. Every full-time employee gets 24 days of paid leave each year. Unused leave can be carried forward up to 10 days. Remote work is allowed 2 days per week with manager approval.";
  const form = new FormData();
  form.append("file", new Blob([text]), "sample-policy.txt");
  docId = (await api("/api/documents", { method: "POST", token, form })).document.id;
  process.stdout.write("2. Sample document uploaded, waiting for it to be processed");
  for (let i = 0; i < 40; i++) {
    const d = (await api(`/api/documents/${docId}`, { token })).document;
    if (d.status === "ready") { console.log(" ... ready."); break; }
    if (d.status === "failed") throw new Error("Processing failed: " + d.error);
    process.stdout.write("."); await new Promise((r) => setTimeout(r, 1500));
  }
}

for (const q of ["How many days of paid leave do employees get each year?", "What is the dress code on Fridays?"]) {
  const r = await api("/api/chat", { method: "POST", token, body: { question: q } });
  console.log(`\nQ: ${q}\nA: ${r.message.text}\n   answered: ${r.message.answered}  sources: ${r.message.sources.map((s) => `${s.title} p.${s.page}`).join(", ") || "none"}`);
}

if (docId) { await api(`/api/documents/${docId}`, { method: "DELETE", token }); console.log("\n3. Sample document deleted."); }
console.log("\nDONE. The backend works end to end.");
