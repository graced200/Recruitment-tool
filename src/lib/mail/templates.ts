// Email templates. Each role has the built-in templates (sent by the tool's own
// triggers) plus any templates Kat creates. Placeholders are filled from the
// candidate's record; an email is never sent with a placeholder left unfilled.

export const BUILT_IN_KEYS = [
  "confirmation",
  "prescreenRejection",
  "cvRejection",
  "round1Invite",
  "round1Reminder",
  "round1Rejection",
  // No Round 2 invite: Round 2 is in person and Kat schedules and invites outside the tool.
  "round2Rejection",
] as const;

export type BuiltInKey = (typeof BUILT_IN_KEYS)[number];
/** Built-in keys, or "custom_<id>" for templates Kat creates. */
export type TemplateKey = BuiltInKey | `custom_${string}`;

export type EmailTemplate = { name: string; subject: string; body: string };
export type EmailTemplates = Record<string, EmailTemplate>;

export const PLACEHOLDERS: { key: string; description: string }[] = [
  { key: "firstName", description: "Candidate's first name" },
  { key: "lastName", description: "Candidate's last name" },
  { key: "fullName", description: "Candidate's full name" },
  { key: "roleTitle", description: "Role title" },
  { key: "round", description: "Interview round, e.g. Round 1" },
  { key: "interviewDate", description: "Interview date" },
  { key: "interviewTime", description: "Interview start time (UK time)" },
  { key: "format", description: "Interview format, e.g. Microsoft Teams" },
  { key: "bookingLink", description: "Candidate's private Round 1 booking link" },
  { key: "interviewers", description: "Interviewers' names" },
  { key: "feedback", description: "Kat's feedback (Round 2 rejection)" },
];

const SIGN_OFF = "Best wishes,\n\nThe STL Partners recruitment team";

// The pre-screen rejection wording should match the careers demo, signed from STL Partners.
// The demo wasn't supplied, so this is placeholder wording to be replaced.
export const DEFAULT_TEMPLATES: Record<BuiltInKey, EmailTemplate> = {
  confirmation: {
    name: "Application confirmation",
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for applying for the {{roleTitle}} role at STL Partners. We have received your application and will be in touch once we have reviewed it.\n\n${SIGN_OFF}`,
  },
  prescreenRejection: {
    name: "Pre-screen rejection",
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for your interest in the {{roleTitle}} role at STL Partners and for the time you took to apply.\n\nWe have reviewed your application against the requirements for this role and, unfortunately, we will not be taking it further on this occasion.\n\nWe wish you every success in your search.\n\n${SIGN_OFF}`,
  },
  cvRejection: {
    name: "CV screening rejection",
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for applying for the {{roleTitle}} role at STL Partners. After careful review of your CV and written answers, we will not be inviting you to interview on this occasion.\n\nWe wish you every success in your search.\n\n${SIGN_OFF}`,
  },
  round1Invite: {
    name: "Round 1 invite with booking link",
    subject: "Interview invitation: {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nWe would like to invite you to a first-round interview for the {{roleTitle}} role. The interview is a 1-hour case study on {{format}}.\n\nPlease book a time within 3 days using your private link:\n\n{{bookingLink}}\n\nDo you need any reasonable adjustments to accommodate a disability? If so, please reply to this email and let us know, so your interviewers can prepare.\n\n${SIGN_OFF}`,
  },
  round1Reminder: {
    name: "Round 1 booking reminder",
    subject: "Reminder: book your interview for {{roleTitle}}",
    body: `Dear {{firstName}},\n\nA reminder to book your first-round interview using your private link:\n\n{{bookingLink}}\n\n${SIGN_OFF}`,
  },
  round1Rejection: {
    name: "Round 1 rejection",
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for interviewing for the {{roleTitle}} role. Unfortunately, we will not be progressing your application on this occasion.\n\n${SIGN_OFF}`,
  },
  round2Rejection: {
    name: "Round 2 rejection with feedback",
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for taking part in the final round for the {{roleTitle}} role. Unfortunately, we will not be making you an offer on this occasion.\n\n{{feedback}}\n\n${SIGN_OFF}`,
  },
};

export function isBuiltIn(key: string): key is BuiltInKey {
  return (BUILT_IN_KEYS as readonly string[]).includes(key);
}

export function placeholdersIn(t: { subject: string; body: string }): string[] {
  return [...new Set([...`${t.subject}\n${t.body}`.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))];
}

export function unknownPlaceholders(t: { subject: string; body: string }): string[] {
  const known = new Set(PLACEHOLDERS.map((p) => p.key));
  return placeholdersIn(t).filter((p) => !known.has(p));
}

export function renderTemplate(
  t: { subject: string; body: string },
  vars: Record<string, string | undefined>,
): { subject: string; body: string; missing: string[] } {
  const missing = placeholdersIn(t).filter((k) => !vars[k]);
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => vars[k] ?? m);
  return { subject: fill(t.subject), body: fill(t.body), missing };
}

/** Stored templates over the defaults, so every built-in always exists. */
export function parseTemplates(json: string): EmailTemplates {
  const stored = JSON.parse(json) as Record<string, Partial<EmailTemplate>>;
  const out: EmailTemplates = {};
  for (const k of BUILT_IN_KEYS) out[k] = { ...DEFAULT_TEMPLATES[k], ...stored[k], name: DEFAULT_TEMPLATES[k].name };
  for (const [k, t] of Object.entries(stored)) {
    // Only Kat's own templates; anything else stored (e.g. a retired built-in) is ignored.
    if (k.startsWith("custom_") && t.subject !== undefined && t.body !== undefined) out[k] = { name: t.name ?? k, subject: t.subject, body: t.body };
  }
  return out;
}

export function templateName(templates: EmailTemplates, key: string): string {
  return templates[key]?.name ?? key;
}
