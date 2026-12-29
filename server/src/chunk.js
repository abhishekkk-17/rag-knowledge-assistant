/**
 * Split page texts into overlapping chunks that remember their page number.
 * pages: [{ page: 1, text: "..." }]
 */
export function chunkPages(pages, { size = 900, overlap = 150 } = {}) {
  const out = [];
  for (const { page, text } of pages) {
    const clean = String(text || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!clean) continue;
    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + size, clean.length);
      if (end < clean.length) {
        // try to end on a sentence / line break in the last 200 characters
        const window = clean.slice(Math.max(start, end - 200), end);
        const m = Math.max(window.lastIndexOf(". "), window.lastIndexOf("\n"), window.lastIndexOf("? "), window.lastIndexOf("! "));
        if (m > 0) end = end - window.length + m + 1;
      }
      const piece = clean.slice(start, end).trim();
      if (piece.length >= 20) out.push({ page, text: piece });
      if (end >= clean.length) break;
      start = Math.max(end - overlap, start + 1);
    }
  }
  return out.map((c, i) => ({ ...c, index: i }));
}
