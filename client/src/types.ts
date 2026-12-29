export type Role = "admin" | "employee";
export interface User { id: string; name: string; email: string; role: Role }
export interface Source { documentId: string; title: string; page: number; snippet: string; score: number }
export interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  answered?: boolean;
  sources?: Source[];
  helpful?: boolean | null;
  createdAt?: string;
}
export interface ConversationSummary { id: string; title: string; updatedAt: string }
export interface DocumentItem {
  id: string; title: string; filename: string; size: number;
  status: "processing" | "ready" | "failed";
  chunkCount?: number; pages?: number; error?: string; createdAt: string;
}
export interface Stats { users: number; documents: number; questions: number; unanswered: number; helpful: number; notHelpful: number }
export interface UnansweredItem { question: string; askedAt: string }
export type View = "chat" | "documents" | "admin";
