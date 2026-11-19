// Encrypted file storage (AES-256-GCM). Two places to keep the encrypted bytes:
// - "disk" (default, local development): files under STORAGE_DIR
// - "db": a table in the database, for hosts without a persistent disk (the Netlify test site,
//   where the database is Neon in London, so CVs stay in the UK)
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";

function key(): Buffer {
  const k = process.env.FILE_ENCRYPTION_KEY;
  if (!k) throw new Error("FILE_ENCRYPTION_KEY is not set");
  const buf = Buffer.from(k, "base64");
  if (buf.length !== 32) throw new Error("FILE_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return buf;
}

const driver = () => (process.env.STORAGE_DRIVER === "db" ? "db" : "disk");
const dir = () => path.resolve(process.env.STORAGE_DIR || "./storage");
const checkKey = (k: string) => {
  if (!/^[\w-]+\.bin$/.test(k)) throw new Error("Bad storage key");
};

export async function storeEncrypted(data: Buffer): Promise<string> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(data), cipher.final()]);
  const blob = Buffer.concat([iv, cipher.getAuthTag(), enc]);
  const storageKey = `${randomUUID()}.bin`;
  if (driver() === "db") {
    await db.storedFile.create({ data: { key: storageKey, data: blob } });
  } else {
    await mkdir(dir(), { recursive: true });
    await writeFile(path.join(dir(), storageKey), blob);
  }
  return storageKey;
}

export async function readDecrypted(storageKey: string): Promise<Buffer> {
  checkKey(storageKey);
  const raw = driver() === "db"
    ? Buffer.from((await db.storedFile.findUniqueOrThrow({ where: { key: storageKey } })).data)
    : await readFile(path.join(dir(), storageKey));
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
}

export async function deleteStored(storageKey: string): Promise<void> {
  checkKey(storageKey);
  if (driver() === "db") await db.storedFile.deleteMany({ where: { key: storageKey } });
  else await unlink(path.join(dir(), storageKey)).catch(() => undefined);
}

/** Check a CV by its contents, not just its name: PDF, .docx (zip) or legacy .doc (OLE). */
export function detectCvType(data: Buffer, fileName: string): "pdf" | "docx" | "doc" | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "pdf" && data.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (ext === "docx" && data[0] === 0x50 && data[1] === 0x4b) return "docx";
  if (ext === "doc" && data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return "doc";
  return null;
}

export const MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
};
