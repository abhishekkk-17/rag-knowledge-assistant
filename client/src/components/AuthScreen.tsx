import { useState, type FormEvent } from "react";
import { api, setToken } from "../api";
import type { User } from "../types";
import Spinner from "./Spinner";

export default function AuthScreen({ onAuthed }: { onAuthed: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = mode === "login" ? await api.login(email, password) : await api.register(name, email, password);
      setToken(res.token);
      onAuthed(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full rounded-xl border border-white/15 bg-bg px-4 py-3 text-[15px] placeholder:text-ink/30 focus:border-coral focus:outline-none";

  return (
    <main className="grid min-h-full lg:grid-cols-2">
      <section className="hidden flex-col justify-between border-r border-line p-12 lg:flex">
        <p className="font-serif text-2xl italic text-coral">Knowledge Assistant</p>
        <div>
          <h1 className="font-serif text-6xl leading-[1.02]">
            Ask your documents.<br />
            <span className="italic text-coral">Get the page.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg text-ink/60">
            Upload policies, handbooks and guides. Ask a question in plain English and get a short answer with the exact source page.
          </p>
        </div>
        <p className="text-sm text-ink/40">Answers come only from your uploaded documents. If it isn't there, the assistant says so.</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="fade-in w-full max-w-sm space-y-4">
          <p className="font-serif text-2xl italic text-coral lg:hidden">Knowledge Assistant</p>
          <h2 className="text-3xl font-medium">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          {mode === "register" && (
            <p className="rounded-xl border border-line bg-panel px-4 py-3 text-sm text-ink/60">
              The first account created becomes the admin and can upload documents.
            </p>
          )}
          {mode === "register" && (
            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm text-ink/60">Name</label>
              <input id="name" className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </div>
          )}
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm text-ink/60">Email</label>
            <input id="email" type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm text-ink/60">Password</label>
            <input id="password" type="password" className={input} value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : undefined} required />
            {mode === "register" && <p className="mt-1.5 text-xs text-ink/40">At least 8 characters.</p>}
          </div>
          {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-3 font-medium text-[#120804] transition hover:brightness-110 disabled:opacity-60">
            {busy && <Spinner />} {mode === "login" ? "Log in" : "Create account"}
          </button>
          <p className="text-center text-sm text-ink/50">
            {mode === "login" ? "New here? " : "Already have an account? "}
            <button type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }} className="text-coral underline underline-offset-4">
              {mode === "login" ? "Create an account" : "Log in"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
