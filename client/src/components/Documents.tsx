import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../api";
import type { DocumentItem } from "../types";
import Spinner from "./Spinner";

const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (s: string) => new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function Status({ d }: { d: DocumentItem }) {
  if (d.status === "ready") return <span className="rounded-full bg-ok/10 px-2.5 py-0.5 text-xs text-ok">Ready</span>;
  if (d.status === "processing") return <span className="flex items-center gap-1.5 rounded-full bg-coral/10 px-2.5 py-0.5 text-xs text-coral"><Spinner size={12} /> Processing</span>;
  return <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs text-red-300">Failed</span>;
}

export default function Documents({ isAdmin }: { isAdmin: boolean }) {
  const [docs, setDocs] = useState<DocumentItem[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try { setDocs((await api.documents()).documents); } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // keep checking while anything is still being processed
  const processing = docs?.some((d) => d.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [processing, load]);

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await api.upload(file, title);
      setFile(null);
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: DocumentItem) {
    if (!window.confirm(`Delete "${d.title}"? The assistant will stop using it.`)) return;
    try { await api.deleteDocument(d.id); await load(); } catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-serif text-4xl">Documents</h1>
      <p className="mt-2 text-ink/60">The assistant answers only from these files.</p>

      {isAdmin && (
        <form onSubmit={upload} className="mt-8 rounded-2xl border border-line bg-panel p-5">
          <p className="mb-4 font-medium">Upload a document</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="file" className="mb-1.5 block text-sm text-ink/60">File (PDF, DOCX, TXT or MD)</label>
              <input
                id="file" ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-line file:px-3 file:py-1.5 file:text-ink"
              />
            </div>
            <div>
              <label htmlFor="title" className="mb-1.5 block text-sm text-ink/60">Title (optional)</label>
              <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Leave Policy"
                className="w-full rounded-xl border border-white/15 bg-bg px-4 py-2.5 text-sm placeholder:text-ink/30 focus:border-coral focus:outline-none" />
            </div>
          </div>
          <button disabled={!file || busy} className="mt-4 flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-sm font-medium text-[#120804] transition hover:brightness-110 disabled:opacity-40">
            {busy && <Spinner />} Upload
          </button>
          <p className="mt-3 text-xs text-ink/40">Scanned PDFs (images of text) can't be read. Maximum 10 MB.</p>
        </form>
      )}

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">{error}</p>}

      <ul className="mt-8 divide-y divide-line rounded-2xl border border-line">
        {docs === null && <li className="px-5 py-6 text-sm text-ink/40">Loading…</li>}
        {docs?.length === 0 && (
          <li className="px-5 py-10 text-center text-ink/50">{isAdmin ? "Nothing here yet. Upload your first document above." : "No documents yet. An admin needs to upload some."}</li>
        )}
        {docs?.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{d.title}</p>
              <p className="mt-0.5 truncate text-xs text-ink/40">
                {d.filename} · {fmtSize(d.size)}{d.status === "ready" && d.pages ? ` · ${d.pages} page${d.pages > 1 ? "s" : ""}` : ""} · {fmtDate(d.createdAt)}
              </p>
              {d.status === "failed" && d.error && <p className="mt-1 text-xs text-red-300">{d.error}</p>}
            </div>
            <Status d={d} />
            {isAdmin && (
              <button onClick={() => remove(d)} aria-label={`Delete ${d.title}`} className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink/60 transition hover:border-red-400/50 hover:text-red-300">
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
