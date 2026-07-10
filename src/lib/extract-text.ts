// Client-side text extraction for intake uploads.
// Supported: .txt/.md/.csv (plain text), .pdf (pdf.js), .docx (mammoth).

import * as pdfjs from "pdfjs-dist";
// Vite: ?url gives us a hashed static URL for the worker, so pdf.js can spawn it.
import pdfWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import mammoth from "mammoth/mammoth.browser";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

export type ExtractKind = "text" | "pdf" | "docx";

export function classify(file: File): ExtractKind | null {
  const n = file.name.toLowerCase();
  if (/\.(txt|md|markdown|csv|tsv|log)$/.test(n) || file.type.startsWith("text/")) return "text";
  if (n.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (
    n.endsWith(".docx") ||
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  return null;
}

export async function extractText(file: File): Promise<string> {
  const kind = classify(file);
  if (!kind) {
    throw new Error(`Unsupported file: ${file.name}. Use .txt / .md / .csv / .pdf / .docx.`);
  }
  if (kind === "text") return file.text();
  if (kind === "pdf") return extractPdf(file);
  return extractDocx(file);
}

async function extractPdf(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const line = content.items
      .map((it) => ("str" in it ? it.str : ""))
      .filter(Boolean)
      .join(" ");
    pages.push(line);
  }
  return pages.join("\n\n");
}

async function extractDocx(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  // mammoth's browser build accepts { arrayBuffer }.
  const result = await mammoth.extractRawText({ arrayBuffer: buf });
  return result.value;
}
