import type { ConversationSummary, DocumentItem, Message, Stats, UnansweredItem, User } from "./types";

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) || "http://localhost:5004").replace(/\/$/, "");
const KEY = "rag_token";

export const getToken = (): string | null => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};
export const setToken = (t: string | null) => {
  try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* storage blocked */ }
};

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function request<T>(path: string, init: RequestInit = {}, isForm = false): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (init.body && !isForm) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers });
  } catch {
    throw new Error("Can't reach the server. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new Error((data as { error?: string }).error || `Request failed (${res.status}).`);
  }
  return data as T;
}

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const api = {
  register: (name: string, email: string, password: string) =>
    request<{ token: string; user: User }>("/api/auth/register", { method: "POST", ...json({ name, email, password }) }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>("/api/auth/login", { method: "POST", ...json({ email, password }) }),
  me: () => request<{ user: User }>("/api/auth/me"),

  documents: () => request<{ documents: DocumentItem[] }>("/api/documents"),
  upload: (file: File, title: string) => {
    const form = new FormData();
    form.append("file", file);
    if (title.trim()) form.append("title", title.trim());
    return request<{ document: DocumentItem }>("/api/documents", { method: "POST", body: form }, true);
  },
  deleteDocument: (id: string) => request<{ ok: true }>(`/api/documents/${id}`, { method: "DELETE" }),

  ask: (question: string, conversationId: string | null) =>
    request<{ conversationId: string; message: Message }>("/api/chat", {
      method: "POST",
      ...json({ question, ...(conversationId ? { conversationId } : {}) }),
    }),
  conversations: () => request<{ conversations: ConversationSummary[] }>("/api/conversations"),
  conversation: (id: string) =>
    request<{ conversation: { id: string; title: string; messages: Message[] } }>(`/api/conversations/${id}`),
  deleteConversation: (id: string) => request<{ ok: true }>(`/api/conversations/${id}`, { method: "DELETE" }),
  feedback: (conversationId: string, messageId: string, helpful: boolean) =>
    request<{ ok: true }>(`/api/conversations/${conversationId}/messages/${messageId}/feedback`, {
      method: "POST",
      ...json({ helpful }),
    }),

  stats: () => request<{ stats: Stats }>("/api/admin/stats"),
  unanswered: () => request<{ questions: UnansweredItem[] }>("/api/admin/unanswered"),
  users: () => request<{ users: User[] }>("/api/admin/users"),
  setRole: (id: string, role: "admin" | "employee") =>
    request<{ user: User }>(`/api/admin/users/${id}/role`, { method: "PATCH", ...json({ role }) }),
};
