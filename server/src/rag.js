import { topK } from "./vector.js";
import { buildAnswerPrompt, NOT_FOUND } from "./prompts.js";

const snippet = (t) => (t.length > 220 ? t.slice(0, 220).trim() + "…" : t);

/**
 * Answer a question from the stored chunks.
 * Returns { answered, answer, sources: [{ documentId, title, page, snippet, score }] }
 */
export async function answerQuestion({ ai, question, chunks, history = [], k = 5, minScore = 0.3 }) {
  if (!chunks.length) return { answered: false, answer: NOT_FOUND, sources: [], reason: "no-documents" };

  const [qvec] = await ai.embed([question], "RETRIEVAL_QUERY");
  const hits = topK(qvec, chunks, k).filter((h) => h.score >= minScore);
  if (!hits.length) return { answered: false, answer: NOT_FOUND, sources: [], reason: "low-similarity" };

  const excerpts = hits.map((h) => ({ title: h.chunk.title, page: h.chunk.page, text: h.chunk.text }));
  const result = await ai.generateJson(buildAnswerPrompt({ question, excerpts, history }));

  const answered = result?.answered === true && typeof result.answer === "string" && result.answer.trim() !== "";
  if (!answered) return { answered: false, answer: NOT_FOUND, sources: [], reason: "model-said-no" };

  let used = Array.isArray(result.used) ? result.used.map(Number).filter((n) => n >= 1 && n <= hits.length) : [];
  used = [...new Set(used)];
  if (!used.length) used = hits.slice(0, 3).map((_, i) => i + 1);

  const sources = used.map((n) => {
    const h = hits[n - 1];
    return {
      documentId: h.chunk.documentId,
      title: h.chunk.title,
      page: h.chunk.page,
      snippet: snippet(h.chunk.text),
      score: Math.round(h.score * 100) / 100,
    };
  });
  return { answered: true, answer: result.answer.trim(), sources };
}
