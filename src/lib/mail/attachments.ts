// Files attached to email templates (for example the presentation task briefing on the final stage
// invite). Kat or the job's hiring manager can add and remove them at any time; every email sent
// from the template carries the files attached to it when it's sent.
import { db } from "../db";
import { audit } from "../audit";
import { isJobManager, type Viewer } from "../access";
import { deleteStored, readDecrypted, storeEncrypted } from "../storage";
import { parseTemplates } from "./templates";

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

const TYPES: Record<string, { mime: string; magic: "pdf" | "zip" | "ole" }> = {
  pdf: { mime: "application/pdf", magic: "pdf" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: "zip" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", magic: "zip" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: "zip" },
  doc: { mime: "application/msword", magic: "ole" },
  ppt: { mime: "application/vnd.ms-powerpoint", magic: "ole" },
};
export const ALLOWED_EXTENSIONS = Object.keys(TYPES);

/** Check the file by its contents, not just its name. */
function detect(data: Buffer, fileName: string) {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const t = TYPES[ext];
  if (!t) return null;
  const ok =
    t.magic === "pdf" ? data.subarray(0, 5).toString("latin1") === "%PDF-"
    : t.magic === "zip" ? data[0] === 0x50 && data[1] === 0x4b
    : data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
  return ok ? t.mime : null;
}

const actorOf = (v: Viewer) => `${v.name} <${v.email}>`;

export async function addAttachment(v: Viewer, roleId: string, templateKey: string, file: { fileName: string; data: Buffer }) {
  if (!isJobManager(v, roleId)) throw new Error("Only Kat or the hiring manager can change templates");
  const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
  const t = parseTemplates(role.templatesJson)[templateKey];
  if (!t) throw new Error("No such template");
  const fileName = file.fileName.split(/[\\/]/).pop()!.trim();
  if (!fileName || file.data.length === 0) throw new Error("Choose a file");
  if (file.data.length > MAX_ATTACHMENT_BYTES) throw new Error("Files can be up to 5MB");
  const mimeType = detect(file.data, fileName);
  if (!mimeType) throw new Error(`Attach a PDF, Word, PowerPoint or Excel file (${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(", ")})`);
  const storageKey = await storeEncrypted(file.data);
  const a = await db.templateAttachment.create({
    data: { roleId, templateKey, fileName, mimeType, size: file.data.length, storageKey, uploadedBy: actorOf(v) },
  });
  await audit("attach_file", { roleId, actor: actorOf(v), detail: `${role.title}: ${t.name}: added ${fileName}` });
  return a;
}

export async function removeAttachment(v: Viewer, attachmentId: string) {
  const a = await db.templateAttachment.findUnique({ where: { id: attachmentId }, include: { role: true } });
  if (!a) throw new Error("That file has already been removed");
  if (!isJobManager(v, a.roleId)) throw new Error("Only Kat or the hiring manager can change templates");
  await db.templateAttachment.delete({ where: { id: a.id } });
  await deleteStored(a.storageKey);
  const t = parseTemplates(a.role.templatesJson)[a.templateKey];
  await audit("remove_file", { roleId: a.roleId, actor: actorOf(v), detail: `${a.role.title}: ${t?.name ?? a.templateKey}: removed ${a.fileName}` });
}

/** Remove every file on a template (when the template is deleted). */
export async function removeTemplateAttachments(roleId: string, templateKey: string) {
  const all = await db.templateAttachment.findMany({ where: { roleId, templateKey } });
  for (const a of all) await deleteStored(a.storageKey);
  await db.templateAttachment.deleteMany({ where: { roleId, templateKey } });
}

export const templateAttachments = (roleId: string, templateKey: string) =>
  db.templateAttachment.findMany({ where: { roleId, templateKey }, orderBy: { createdAt: "asc" } });

/** The files to send with an email, read at send time. A file removed since is skipped. */
export async function loadForSending(attachmentsJson: string | null) {
  const listed = JSON.parse(attachmentsJson ?? "[]") as { id: string; fileName: string }[];
  if (listed.length === 0) return [];
  const rows = await db.templateAttachment.findMany({ where: { id: { in: listed.map((x) => x.id) } } });
  return Promise.all(rows.map(async (a) => ({ fileName: a.fileName, mimeType: a.mimeType, data: await readDecrypted(a.storageKey) })));
}

export function attachmentNames(json: string | null): string[] {
  return (JSON.parse(json ?? "[]") as { fileName: string }[]).map((x) => x.fileName);
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`;
}
