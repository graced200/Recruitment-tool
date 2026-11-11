// CV redaction. On upload the tool extracts the CV's text and redacts the
// candidate's name, universities, email, phone, address and LinkedIn. Kat checks
// the redacted copy (and can redact more by hand) before releasing it to the screener.
//
// The redacted copy is text, not the original layout: blacking out a PDF reliably
// means removing the text underneath, and a plain-text copy can't leak anything hidden.

import type { University } from "./universities";

export const MARK = "[REDACTED]";

export type RedactionTerms = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  universities: string[]; // names the candidate entered
  universityList: University[]; // the cycle's list, with aliases
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word, case-insensitive matcher for a literal phrase, tolerant of extra spaces. */
function phrase(p: string): RegExp | null {
  const t = p.trim();
  if (t.length < 2) return null;
  const body = t.split(/\s+/).map(escape).join("\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "giu");
}

const PATTERNS: { label: string; re: RegExp }[] = [
  { label: "email", re: /[\w.+-]+@[\w-]+(\.[\w-]+)+/g },
  { label: "LinkedIn", re: /(https?:\/\/)?([\w-]+\.)?linkedin\.com\/[^\s,;)]*/gi },
  // Phone numbers: +44 / 0 prefixed, 10–13 digits with spaces, dots, dashes or brackets
  { label: "phone", re: /(?<!\d)(\+\d{1,3}[\s.-]?)?\(?0?\d{2,5}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?!\d)/g },
  // A line containing a UK postcode is treated as an address line
  { label: "address", re: /^.*\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b.*$/gim },
  // Generic university and college names not on the list
  // (Spaces only, never newlines, so a match can't swallow the next line.)
  { label: "university", re: /(?<![\p{L}])(University|Universit[éeà]|Universidad|Università|Universität|Hochschule)[ \t]+((of|de|di|del)[ \t]+)?[\p{Lu}][\p{L}'-]+([ \t]+[\p{Lu}][\p{L}'-]+){0,3}/gu },
  { label: "university", re: /(?<![\p{L}])([\p{Lu}][\p{L}'-]+[ \t]+){1,3}(University|College|Institute of Technology|Polytechnic)(?![\p{L}])/gu },];

export type RedactionResult = { text: string; count: number; found: Record<string, number> };

export function redactText(text: string, terms: RedactionTerms, extraPhrases: string[] = []): RedactionResult {
  const found: Record<string, number> = {};
  let out = text;
  const apply = (label: string, re: RegExp | null) => {
    if (!re) return;
    out = out.replace(re, () => {
      found[label] = (found[label] ?? 0) + 1;
      return MARK;
    });
  };

  // Longest phrases first, so "University College London" goes before "London".
  const uniNames = new Set<string>();
  for (const u of terms.universityList) [u.name, ...(u.aliases ?? [])].forEach((n) => uniNames.add(n));
  terms.universities.forEach((n) => uniNames.add(n));
  const literal: { label: string; p: string }[] = [
    { label: "name", p: `${terms.firstName} ${terms.lastName}` },
    { label: "email", p: terms.email },
    ...[...uniNames].map((p) => ({ label: "university", p })),
    ...extraPhrases.map((p) => ({ label: "manual", p })),
  ].sort((a, b) => b.p.length - a.p.length);

  for (const { label, p } of literal) apply(label, phrase(p));
  for (const { label, re } of PATTERNS) apply(label, re);
  // Phone as the candidate typed it, digits only, in case its format is unusual
  const digits = terms.phone.replace(/\D/g, "");
  if (digits.length >= 7) apply("phone", new RegExp(digits.split("").join("[\\s.()-]*"), "g"));
  // Single names last
  apply("name", phrase(terms.firstName));
  apply("name", phrase(terms.lastName));

  // Collapse runs like "[REDACTED] [REDACTED]" into one
  out = out.replace(/\[REDACTED\]([ \t,|-]*\[REDACTED\])+/g, MARK);
  const count = Object.values(found).reduce((a, b) => a + b, 0);
  return { text: out, count, found };
}

/** Which identifying terms appear in a piece of text (used to warn Kat about written answers). */
export function findIdentifiers(text: string, terms: RedactionTerms): string[] {
  const hits = new Set<string>();
  const r = redactText(text, terms);
  if (r.found.name) hits.add("the candidate's name");
  if (r.found.university) hits.add("a university");
  if (r.found.email) hits.add("an email address");
  if (r.found.phone) hits.add("a phone number");
  if (r.found.LinkedIn) hits.add("a LinkedIn link");
  if (r.found.address) hits.add("an address");
  return [...hits];
}

// ---- Text extraction ----

export async function extractCvText(data: Buffer, mimeType: string): Promise<string | null> {
  try {
    if (mimeType === "application/pdf") return await extractPdf(data);
    if (mimeType.includes("wordprocessingml")) {
      const mammoth = await import("mammoth");
      const r = await mammoth.extractRawText({ buffer: data });
      return r.value.trim() || null;
    }
    return null; // legacy .doc: Kat prepares the redacted copy by hand
  } catch {
    return null;
  }
}

async function extractPdf(data: Buffer): Promise<string | null> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true, isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    let line = "";
    const lines: string[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
      }
    }
    if (line) lines.push(line);
    pages.push(lines.join("\n"));
  }
  await doc.destroy();
  const text = pages.join("\n\n").trim();
  return text || null;
}

export async function countPdfPages(data: Buffer): Promise<number | null> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
    const n = doc.numPages;
    await doc.destroy();
    return n;
  } catch {
    return null;
  }
}
