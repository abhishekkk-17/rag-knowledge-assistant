import { useEffect, useState } from "react";
import { api } from "../api";
import type { Stats, UnansweredItem, User } from "../types";

const Tile = ({ label, value, hint }: { label: string; value: number | string; hint?: string }) => (
  <div className="rounded-2xl border border-line bg-panel p-5">
    <p className="font-serif text-4xl">{value}</p>
    <p className="mt-1 text-sm text-ink/60">{label}</p>
    {hint && <p className="mt-0.5 text-xs text-ink/30">{hint}</p>}
  </div>
);

export default function Admin({ me }: { me: User }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [questions, setQuestions] = useState<UnansweredItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [s, q, u] = await Promise.all([api.stats(), api.unanswered(), api.users()]);
      setStats(s.stats); setQuestions(q.questions); setUsers(u.users);
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { load(); }, []);

  async function toggleRole(u: User) {
    setError("");
    try { await api.setRole(u.id, u.role === "admin" ? "employee" : "admin"); await load(); } catch (e) { setError((e as Error).message); }
  }

  const rated = stats ? stats.helpful + stats.notHelpful : 0;
  const helpfulPct = rated ? `${Math.round((stats!.helpful / rated) * 100)}%` : "–";

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-serif text-4xl">Admin</h1>
      <p className="mt-2 text-ink/60">See how the assistant is doing and what people are asking.</p>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">{error}</p>}

      {stats && (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Questions asked" value={stats.questions} />
          <Tile label="Not answered" value={stats.unanswered} hint="Missing from documents" />
          <Tile label="Marked helpful" value={helpfulPct} hint={rated ? `${rated} rated` : "No ratings yet"} />
          <Tile label="Documents ready" value={stats.documents} />
        </div>
      )}

      <section className="mt-10">
        <h2 className="text-xl font-medium">Questions it couldn't answer</h2>
        <p className="mt-1 text-sm text-ink/50">These are gaps. Upload a document that covers them.</p>
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
          {questions.length === 0 && <li className="px-5 py-6 text-sm text-ink/40">Nothing yet. Every question so far has been answered.</li>}
          {questions.map((q, i) => (
            <li key={i} className="flex items-start justify-between gap-4 px-5 py-3.5">
              <p className="text-[15px]">{q.question}</p>
              <time className="shrink-0 text-xs text-ink/40">{new Date(q.askedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</time>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10 pb-10">
        <h2 className="text-xl font-medium">People</h2>
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{u.name}{u.id === me.id && <span className="ml-2 text-xs text-ink/40">(you)</span>}</p>
                <p className="truncate text-xs text-ink/40">{u.email}</p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs ${u.role === "admin" ? "bg-coral/10 text-coral" : "bg-line text-ink/60"}`}>{u.role}</span>
              {u.id !== me.id && (
                <button onClick={() => toggleRole(u)} className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink/60 transition hover:border-ink/30 hover:text-ink">
                  {u.role === "admin" ? "Make employee" : "Make admin"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
