/* Ultra-powerful offline PDF resume extractor with multi-page header/footer
   deduplication, glyph/ligature normalization, hyperlink harvesting, and
   per-page Tesseract.js OCR fallback for scanned or image-only PDFs. */
import os from "node:os";
import { PDFParse } from "pdf-parse";
import { createWorker } from "tesseract.js";
import { extractFromText } from "./text.mjs";

const MIN_PAGE_TEXT_CHARS = 40;
const PAGE_MARKER = /^(?:--\s*\d+\s+of\s+\d+\s*--|page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+)$/i;

function normalizePdfText(str) {
  return String(str || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/\u00ad/g, "")
    .replace(/ﬁ/g, "fi")
    .replace(/ﬂ/g, "fl")
    .replace(/ﬀ/g, "ff")
    .replace(/ﬃ/g, "ffi")
    .replace(/ﬄ/g, "ffl")
    // Convert PDF Private-Use Area bullets (Wingdings/Symbol) and standard bullets cleanly
    .replace(/^[ \t]*[\uf000-\uf0ff•▪●◦‣⁃➢➤✓✔]\s*/gm, "- ")
    .replace(/[ \t]+[\uf000-\uf0ff•▪●◦]\s*/g, " | ")
    .replace(/[\uf000-\uf0ff]/g, " ")
    // Fix missing space after comma before digits or capitalized words (common in PDF text runs)
    .replace(/,([A-Z0-9])/g, ", $1")
    .replace(/[ \t]{2,}/g, " ");
}

function stripRepeatingHeadersFooters(pageTexts) {
  if (pageTexts.length < 2) return pageTexts.join("\n\n");

  const splitLines = pageTexts.map((t) =>
    t.split("\n").map((l) => l.trim()).filter((l) => l && !PAGE_MARKER.test(l))
  );

  // Count lines appearing at the top 2 or bottom 2 positions across pages
  const edgeFreq = new Map();
  for (const lines of splitLines) {
    const edges = new Set([...lines.slice(0, 2), ...lines.slice(-2)]);
    for (const line of edges) {
      if (line.length >= 6 && line.length <= 140) {
        edgeFreq.set(line, (edgeFreq.get(line) || 0) + 1);
      }
    }
  }

  const repeated = new Set([...edgeFreq.entries()].filter(([, n]) => n >= 2).map(([l]) => l));
  const seenRepeated = new Set();

  return splitLines
    .map((lines, pageIdx) =>
      lines
        .filter((line, idx) => {
          const isEdge = idx < 2 || idx >= lines.length - 2;
          if (!isEdge || !repeated.has(line)) return true;
          // Keep the first occurrence only if it looks like a contact line, drop duplicates
          if (/@|linkedin\.com|github\.com|\+?\d{6,}/i.test(line) && !seenRepeated.has(line) && pageIdx === 0) {
            seenRepeated.add(line);
            return true;
          }
          // Drop repeated running headers/footers on subsequent pages (and dateline headers on page 1)
          seenRepeated.add(line);
          return false;
        })
        .join("\n")
    )
    .join("\n\n");
}

async function ocrPages(parser, pageNumbers, totalPages, log) {
  log?.(`running offline OCR on ${pageNumbers.length === totalPages ? "all" : pageNumbers.length} PDF page(s)…`);
  const shot = await parser.getScreenshot({
    scale: 2.5,
    ...(pageNumbers.length < totalPages ? { partial: pageNumbers } : {}),
  });
  const pages = shot?.pages || [];
  if (!pages.length) return new Map();

  const worker = await createWorker("eng", 1, { cachePath: os.tmpdir() });
  const out = new Map();
  try {
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const data = p?.data;
      if (!data) continue;
      const pageNum = p.pageNumber || pageNumbers[i] || i + 1;
      log?.(`OCR scanning page ${pageNum}/${totalPages}…`);
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      const { data: ocr } = await worker.recognize(buf);
      if (ocr?.text) out.set(pageNum, normalizePdfText(ocr.text));
    }
  } finally {
    await worker.terminate().catch(() => {});
  }
  return out;
}

export async function extractFromPdf(buf, prev, log) {
  const parser = new PDFParse({ data: buf });
  let pageTexts = [];
  let links = [];
  let infoTitle = "";
  let infoAuthor = "";

  try {
    const result = await parser.getText();
    const rawPages = result?.pages?.length
      ? result.pages.map((p, idx) => ({ num: p.num || idx + 1, text: normalizePdfText(p.text || "") }))
      : [{ num: 1, text: normalizePdfText(result?.text || "") }];

    try {
      const hl = await parser.getHyperlinks();
      for (const page of hl?.pages || []) {
        for (const link of page?.links || []) {
          if (link?.url) links.push(link.url);
        }
      }
    } catch {
      /* hyperlink extraction is best-effort */
    }

    try {
      const info = await parser.getInfo();
      infoTitle = String(info?.info?.Title || "").trim();
      infoAuthor = String(info?.info?.Author || "").trim();
    } catch {
      /* metadata extraction is best-effort */
    }

    // Check every page individually so mixed text + scanned-image PDFs also get OCR'd
    const blankPages = rawPages
      .filter((p) => p.text.replace(/\s+/g, "").length < MIN_PAGE_TEXT_CHARS)
      .map((p) => p.num);

    if (blankPages.length > 0) {
      const ocrMap = await ocrPages(parser, blankPages, rawPages.length, log);
      for (const p of rawPages) {
        if (ocrMap.has(p.num)) p.text = ocrMap.get(p.num);
      }
    }

    pageTexts = rawPages.map((p) => p.text).filter((t) => t.trim().length > 0);
  } finally {
    await parser.destroy().catch(() => {});
  }

  let text = stripRepeatingHeadersFooters(pageTexts);
  if (!text.trim()) {
    throw new Error("could not extract any text from this PDF, even after OCR");
  }

  // Append any embedded hyperlinks (LinkedIn, GitHub, email, portfolio) not already visible in text
  const missingLinks = [...new Set(links)].filter((u) => !text.includes(u));
  if (missingLinks.length) {
    text = `${text}\n\n${missingLinks.join("\n")}`;
  }

  return extractFromText(text, prev, { authorHint: infoAuthor, titleHint: infoTitle });
}
