import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken, setUnauthorizedHandler } from "./api";
import type { ConversationSummary, User, View } from "./types";
import AuthScreen from "./components/AuthScreen";
import Sidebar from "./components/Sidebar";
import Chat from "./components/Chat";
import Documents from "./components/Documents";
import Admin from "./components/Admin";
import Spinner from "./components/Spinner";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(() => !!getToken());
  const [view, setView] = useState<View>("chat");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setConversations([]);
    setActiveId(null);
    setView("chat");
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api.me().then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setBooting(false));
  }, [logout]);

  const refreshList = useCallback(async () => {
    try { setConversations((await api.conversations()).conversations); } catch { /* the chat view shows real errors */ }
  }, []);

  useEffect(() => { if (user) refreshList(); }, [user, refreshList]);

  if (booting) {
    return <div className="flex h-full items-center justify-center text-coral"><Spinner size={28} /></div>;
  }
  if (!user) return <AuthScreen onAuthed={setUser} />;

  const go = (v: View) => { setView(v); setMenuOpen(false); };
  const newChat = () => { setActiveId(null); setChatKey((k) => k + 1); go("chat"); };
  const openConversation = (id: string) => { setActiveId(id); setChatKey((k) => k + 1); go("chat"); };
  const deleteConversation = async (id: string) => {
    if (!window.confirm("Delete this chat?")) return;
    try { await api.deleteConversation(id); } catch { /* ignore, list refresh shows truth */ }
    if (activeId === id) newChat();
    refreshList();
  };

  return (
    <div className="flex h-full">
      <Sidebar
        user={user} view={view} conversations={conversations} activeId={activeId} open={menuOpen}
        onClose={() => setMenuOpen(false)} onView={go} onNewChat={newChat}
        onOpenConversation={openConversation} onDeleteConversation={deleteConversation} onLogout={logout}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3 md:hidden">
          <button onClick={() => setMenuOpen(true)} aria-label="Open menu" className="rounded-lg border border-line px-3 py-1.5 text-sm">Menu</button>
          <p className="font-serif text-xl italic text-coral">Knowledge Assistant</p>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          {view === "chat" && (
            <Chat
              key={chatKey}
              conversationId={activeId}
              onConversation={(id) => { setActiveId(id); refreshList(); }}
              onGoDocuments={() => go("documents")}
              isAdmin={user.role === "admin"}
            />
          )}
          {view === "documents" && <Documents isAdmin={user.role === "admin"} />}
          {view === "admin" && user.role === "admin" && <Admin me={user} />}
        </main>
      </div>
    </div>
  );
}
