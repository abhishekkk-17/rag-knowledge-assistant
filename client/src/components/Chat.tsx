import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../api";
import type { Message, Source } from "../types";

const SUGGESTIONS = [
  "How many days of leave do employees get?",
  "What is the process for claiming expenses?",
  "Summarise the remote work policy",
];

function SourceList({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="mb-2 text-xs text-ink/40">Sources</p>
      <ul className="flex flex-wrap gap-2">
        {sources.map((s, i) => (
          <li key={`${s.documentId}-${s.page}-${i}`}>
            <button
              onClick={() => setOpen(open === i ? null : i)}
              aria-expanded={open === i}
              className={`rounded-full border px-3 py-1 text-xs transition ${open === i ? "border-coral text-coral" : "border-line text-ink/70 hover:border-ink/30"}`}
            >
              {s.title} · page {s.page}
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <blockquote className="mt-3 rounded-xl border border-line bg-bg px-4 py-3 text-sm leading-relaxed text-ink/70">
          {sources[open].snippet}
        </blockquote>
      )}
    </div>
  );
}

function Bubble({ m, onFeedback }: { m: Message; onFeedback: (id: string, helpful: boolean) => void }) {
  if (m.role === "user") {
    return (
      <div className="fade-in ml-auto max-w-[85%] rounded-2xl rounded-tr-md bg-coral px-4 py-3 text-[15px] text-[#120804] sm:max-w-[70%]">
        {m.text}
      </div>
    );
  }
  const notFound = m.answered === false;
  return (
    <div className="fade-in max-w-[92%] sm:max-w-[80%]">
      <div className={`rounded-2xl rounded-tl-md border px-5 py-4 ${notFound ? "border-line bg-bg text-ink/60" : "border-line bg-panel"}`}>
        {notFound && <p className="mb-1 text-xs text-ink/40">Not in your documents</p>}
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.text}</p>
        {m.sources && m.sources.length > 0 && <SourceList sources={m.sources} />}
      </div>
      {!notFound && (
        <div className="mt-2 flex items-center gap-2 pl-1 text-xs text-ink/40">
          <span>Was this helpful?</span>
          {([true, false] as const).map((v) => (
            <button
              key={String(v)}
              onClick={() => onFeedback(m.id, v)}
              aria-pressed={m.helpful === v}
              className={`rounded-full border px-2.5 py-0.5 transition ${m.helpful === v ? "border-coral text-coral" : "border-line hover:border-ink/30 hover:text-ink/70"}`}
            >
              {v ? "Yes" : "No"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  conversationId: string | null;
  onConversation: (id: string) => void;
  onGoDocuments: () => void;
  isAdmin: boolean;
}

export default function Chat({ conversationId, onConversation, onGoDocuments, isAdmin }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState("");
  const [readyDocs, setReadyDocs] = useState<number | null>(null);
  const convRef = useRef<string | null>(conversationId);
  const justCreated = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.documents().then((r) => setReadyDocs(r.documents.filter((d) => d.status === "ready").length)).catch(() => setReadyDocs(null));
  }, []);

  useEffect(() => {
    convRef.current = conversationId;
    if (!conversationId) { setMessages([]); return; }
    // a conversation we just created is already on screen, so only fetch when opening an older one
    if (justCreated.current === conversationId) { justCreated.current = null; return; }
    let alive = true;
    setLoadingHistory(true);
    setError("");
    api.conversation(conversationId)
      .then((r) => { if (alive) setMessages(r.conversation.messages); })
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoadingHistory(false));
    return () => { alive = false; };
  }, [conversationId]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, loading]);

  async function send(text: string) {
    const question = text.trim();
    if (question.length < 3 || loading) return;
    setError("");
    setInput("");
    setLoading(true);
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", text: question }]);
    try {
      const res = await api.ask(question, convRef.current);
      if (!convRef.current) { convRef.current = res.conversationId; justCreated.current = res.conversationId; onConversation(res.conversationId); }
      setMessages((m) => [...m, res.message]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function feedback(id: string, helpful: boolean) {
    const cid = convRef.current;
    if (!cid) return;
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, helpful } : m)));
    try { await api.feedback(cid, id, helpful); } catch (e) { setError((e as Error).message); }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); }
  }

  const empty = !messages.length && !loadingHistory;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6">
          {loadingHistory && <p className="text-sm text-ink/40">Loading conversation…</p>}

          {empty && (
            <div className="fade-in my-auto py-10">
              <h1 className="font-serif text-4xl leading-tight sm:text-5xl">What do you want to <span className="italic text-coral">find out?</span></h1>
              {readyDocs === 0 ? (
                <p className="mt-4 max-w-lg text-ink/60">
                  No documents have been uploaded yet.{" "}
                  {isAdmin ? (
                    <button onClick={onGoDocuments} className="text-coral underline underline-offset-4">Upload your first document</button>
                  ) : (
                    "Ask an admin to upload some, then come back and ask away."
                  )}
                </p>
              ) : (
                <>
                  <p className="mt-4 max-w-lg text-ink/60">Ask in plain English. Every answer shows the document and page it came from.</p>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button key={s} onClick={() => send(s)} className="rounded-full border border-line px-4 py-2 text-sm text-ink/70 transition hover:border-coral hover:text-ink">
                        {s}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {messages.map((m) => <Bubble key={m.id} m={m} onFeedback={feedback} />)}

          {loading && (
            <div className="flex w-fit items-center gap-1.5 rounded-2xl rounded-tl-md border border-line bg-panel px-5 py-4" aria-label="Assistant is typing">
              <span className="dot h-2 w-2 rounded-full bg-coral" /><span className="dot h-2 w-2 rounded-full bg-coral" /><span className="dot h-2 w-2 rounded-full bg-coral" />
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-line bg-bg px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-3xl">
          {error && <p role="alert" className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">{error}</p>}
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-panel p-2 focus-within:border-coral">
            <label htmlFor="question" className="sr-only">Your question</label>
            <textarea
              id="question"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              maxLength={600}
              placeholder="Ask a question about your documents…"
              className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] placeholder:text-ink/30 focus:outline-none"
            />
            <button
              onClick={() => send(input)}
              disabled={loading || input.trim().length < 3}
              className="rounded-xl bg-coral px-5 py-2.5 text-sm font-medium text-[#120804] transition hover:brightness-110 disabled:opacity-40"
            >
              Ask
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-ink/30">Enter to send · Shift+Enter for a new line</p>
        </div>
      </div>
    </div>
  );
}
