import mammoth from "mammoth";
import { UserError } from "./errors.js";

const TYPES = { pdf: "pdf", docx: "docx", txt: "txt", md: "txt" };

export function fileKind(filename = "") {
  const ext = filename.toLowerCase().split(".").pop();
  return TYPES[ext] || null;
}

/** Returns [{ page, text }] */
export async function extractPages(buffer, filename) {
  const kind = fileKind(filename);
  if (!kind) throw new UserError("Only PDF, DOCX, TXT and MD files are supported.", 400);

  if (kind === "txt") return [{ page: 1, text: buffer.toString("utf8") }];

  if (kind === "docx") {
    const { value } = await mammoth.extractRawText({ buffer });
    return [{ page: 1, text: value }];
  }

  // PDF: read text page by page with pdf.js
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise;
  } catch {
    throw new UserError("This PDF could not be read. It may be damaged or password-protected.", 400);
  }
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    let text = "";
    for (const item of content.items) {
      text += item.str;
      text += item.hasEOL ? "\n" : " ";
    }
    pages.push({ page: n, text });
  }
  await pdf.destroy();
  return pages;
}
