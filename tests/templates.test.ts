import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTemplate, deleteTemplate, updateTemplate } from "@/lib/roleAdmin";
import { parseTemplates, renderTemplate } from "@/lib/mail/templates";
import { sendNow } from "@/lib/mail/queue";
import { submitApplication } from "@/lib/applications";
import { DEMO_CANDIDATES, GC_SLUG, demoCv, seedGraduateConsultantRole } from "@/lib/seedData";
import { resetDb } from "./helpers";

let roleId = "";
beforeAll(async () => {
  await resetDb();
  roleId = (await seedGraduateConsultantRole()).id;
});

describe("Email templates", () => {
  it("Kat can create, edit and delete her own templates; built-ins can't be deleted", async () => {
    const key = await createTemplate(roleId, { name: "Interview day directions", subject: "Directions", body: "Dear {{firstName}}, see you soon." }, "Kat");
    await updateTemplate(roleId, key, { name: "Office directions", subject: "Directions", body: "Dear {{fullName}}" }, "Kat");
    let t = parseTemplates((await db.role.findUniqueOrThrow({ where: { id: roleId } })).templatesJson);
    expect(t[key].name).toBe("Office directions");
    await expect(deleteTemplate(roleId, "confirmation", "Kat")).rejects.toThrow(/edited but not deleted/);
    await deleteTemplate(roleId, key, "Kat");
    t = parseTemplates((await db.role.findUniqueOrThrow({ where: { id: roleId } })).templatesJson);
    expect(t[key]).toBeUndefined();
    expect(t.confirmation).toBeDefined();
  });

  it("rejects placeholders the tool doesn't know", async () => {
    await expect(createTemplate(roleId, { name: "x", subject: "Hi {{nickname}}", body: "x" }, "Kat")).rejects.toThrow(/Unknown placeholder/);
  });

  it("has a built-in Round 2 invite with the interview details (sent by the Round 2 scheduler)", () => {
    const t = parseTemplates("{}").round2Invite;
    expect(t.body).toMatch(/\{\{interviewDate\}\} at \{\{interviewTime\}\}[\s\S]*Our address is: \{\{location\}\}/);
  });

  it("fills date, time, format and interviewers in a template", () => {
    const t = { subject: "Interview", body: "On {{interviewDate}} at {{interviewTime}}, {{format}}, with {{interviewers}}" };
    const r = renderTemplate(t, {
      firstName: "Amira", roleTitle: "Graduate Consultant", interviewDate: "Tuesday 9 March 2027",
      interviewTime: "10:00", format: "In person", interviewers: "A, B and C",
    });
    expect(r.missing).toEqual([]);
    expect(r.body).toContain("Tuesday 9 March 2027");
    expect(r.body).toContain("A, B and C");
  });

  it("the Round 1 invite asks about reasonable adjustments", () => {
    expect(parseTemplates("{}").round1Invite.body).toMatch(/reasonable adjustments/);
  });

  it("won't send an email with a placeholder it can't fill", async () => {
    const key = await createTemplate(roleId, { name: "Needs a date", subject: "Your interview", body: "See you on {{interviewDate}}" }, "Kat");
    const r = await submitApplication(GC_SLUG, DEMO_CANDIDATES.pass, { fileName: "cv.pdf", data: demoCv(DEMO_CANDIDATES.pass) }, new Date("2027-01-20T10:00:00Z"));
    const id = (r as { candidateId: string }).candidateId;
    await expect(sendNow({ candidateId: id, template: key })).rejects.toThrow(/interviewDate/);
  });
});

describe("Database file storage (Netlify test site)", () => {
  it("stores, reads back and deletes encrypted files in the database", async () => {
    const { storeEncrypted, readDecrypted, deleteStored } = await import("@/lib/storage");
    process.env.STORAGE_DRIVER = "db";
    try {
      const key = await storeEncrypted(Buffer.from("%PDF-1.4 test"));
      const row = await db.storedFile.findUniqueOrThrow({ where: { key } });
      expect(Buffer.from(row.data).toString()).not.toContain("%PDF"); // encrypted at rest
      expect((await readDecrypted(key)).toString()).toBe("%PDF-1.4 test");
      await deleteStored(key);
      expect(await db.storedFile.count({ where: { key } })).toBe(0);
    } finally {
      delete process.env.STORAGE_DRIVER;
    }
  });
});
