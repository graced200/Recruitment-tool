// Subject access export: everything held on one candidate. Kat reviews it before sending.
import { db } from "./db";
import { audit } from "./audit";
import { canSeeEqualOpportunities, isJobManager, type Viewer } from "./access";
import { parseCriteria } from "./criteria";
import { getRedactedCv } from "./screening";

export async function exportCandidate(v: Viewer, candidateId: string) {
  const c = await db.candidate.findUniqueOrThrow({
    where: { id: candidateId },
    include: {
      role: true,
      documents: true,
      emails: { orderBy: { createdAt: "asc" } },
      scores: { include: { user: true } },
      history: { orderBy: { enteredAt: "asc" } },
      audit: { orderBy: { at: "asc" } },
    },
  });
  if (!isJobManager(v, c.roleId)) throw new Error("Only Kat or this job's hiring manager can export a candidate");
  const criteria = parseCriteria(c.role.criteriaJson);
  const eo = c.eoRef && canSeeEqualOpportunities(v) ? await db.equalOpportunities.findUnique({ where: { ref: c.eoRef } }) : null;

  const data = {
    exportedAt: new Date().toISOString(),
    exportedBy: v.name,
    job: c.role.title,
    candidate: {
      name: `${c.firstName} ${c.lastName}`, email: c.email, phone: c.phone, linkedIn: c.linkedIn,
      source: c.sourceOther ? `${c.source}: ${c.sourceOther}` : c.source,
      rightToWork: c.rightToWork, needsSponsorship: c.needsSponsorship, startMonth: c.startMonth, graduationMonth: c.graduationMonth,
      adjustments: c.adjustments, adjustmentsResponse: c.adjustmentsResponse, submittedAt: c.submittedAt,
    },
    application: JSON.parse(c.applicationJson),
    preScreening: { automaticResult: c.prescreenOutcome, checks: JSON.parse(c.prescreenChecks), manualChecks: JSON.parse(c.manualChecksJson), manualDecisionReason: c.manualReason },
    status: { stage: c.stage, outcome: c.outcome, reason: c.outcomeReason, at: c.outcomeAt },
    statusHistory: c.history.map((h) => ({ stage: h.stage, entered: h.enteredAt, left: h.leftAt, result: h.result })),
    documents: c.documents.map((d) => ({ kind: d.kind, fileName: d.fileName, sizeBytes: d.sizeBytes })),
    redactedCv: await getRedactedCv(c.id),
    scores: c.scores.map((s) => ({
      stage: s.stage, scorer: s.user.name, total: s.total, maxTotal: s.maxTotal, decision: s.decision, submittedAt: s.submittedAt,
      comment: s.overallComment,
      criteria: (JSON.parse(s.itemsJson) as { criterionId: string; value: number; comment?: string }[]).map((i) => ({
        criterion: criteria[s.stage]?.find((cr) => cr.id === i.criterionId)?.name ?? i.criterionId, score: i.value, comment: i.comment,
      })),
    })),
    emails: c.emails.map((e) => ({ direction: e.direction === "in" ? "received" : "sent", subject: e.subject, body: e.body, to: e.toAddress, from: e.fromAddress, status: e.status, sentAt: e.sentAt, cancelledAt: e.cancelledAt })),
    equalOpportunities: eo ? JSON.parse(eo.answersJson) : undefined,
    activity: c.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, detail: a.detail })),
  };
  await audit("export", { candidateId, roleId: c.roleId, actor: `${v.name} <${v.email}>`, detail: "Exported everything held on the candidate" });
  return data;
}
