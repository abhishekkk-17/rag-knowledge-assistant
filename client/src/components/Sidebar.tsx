import type { ConversationSummary, User, View } from "../types";

interface Props {
  user: User;
  view: View;
  conversations: ConversationSummary[];
  activeId: string | null;
  open: boolean;
  onClose: () => void;
  onView: (v: View) => void;
  onNewChat: () => void;
  onOpenConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onLogout: () => void;
}

export default function Sidebar(p: Props) {
  const nav = (v: View, label: string) => (
    <button
      onClick={() => p.onView(v)}
      aria-current={p.view === v ? "page" : undefined}
      className={`w-full rounded-xl px-3 py-2 text-left text-sm transition ${p.view === v ? "bg-line text-ink" : "text-ink/60 hover:bg-panel hover:text-ink"}`}
    >
      {label}
    </button>
  );

  return (
    <>
      {p.open && <div className="fixed inset-0 z-20 bg-black/60 md:hidden" onClick={p.onClose} aria-hidden="true" />}
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-line bg-bg transition-transform md:static md:translate-x-0 ${p.open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="px-5 pb-3 pt-6">
          <p className="font-serif text-2xl italic text-coral">Knowledge Assistant</p>
        </div>

        <div className="space-y-1 px-3">
          <button onClick={p.onNewChat} className="mb-3 w-full rounded-xl border border-line px-3 py-2.5 text-left text-sm font-medium transition hover:border-coral">
            + New chat
          </button>
          {nav("chat", "Chat")}
          {nav("documents", "Documents")}
          {p.user.role === "admin" && nav("admin", "Admin")}
        </div>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-3">
          <p className="mb-2 px-3 text-xs text-ink/40">Recent chats</p>
          {p.conversations.length === 0 && <p className="px-3 text-sm text-ink/30">No chats yet.</p>}
          <ul className="space-y-0.5">
            {p.conversations.map((c) => (
              <li key={c.id} className="group flex items-center">
                <button
                  onClick={() => p.onOpenConversation(c.id)}
                  className={`min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left text-sm transition ${p.activeId === c.id && p.view === "chat" ? "bg-panel text-ink" : "text-ink/60 hover:bg-panel hover:text-ink"}`}
                >
                  {c.title}
                </button>
                <button
                  onClick={() => p.onDeleteConversation(c.id)}
                  aria-label={`Delete chat ${c.title}`}
                  className="ml-1 rounded-md px-2 py-1 text-ink/30 opacity-0 transition hover:text-red-300 focus:opacity-100 group-hover:opacity-100"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-line p-4">
          <p className="truncate text-sm font-medium">{p.user.name}</p>
          <p className="truncate text-xs text-ink/40">{p.user.email} · {p.user.role}</p>
          <button onClick={p.onLogout} className="mt-3 text-xs text-ink/50 underline underline-offset-4 hover:text-ink">Log out</button>
        </div>
      </aside>
    </>
  );
}
