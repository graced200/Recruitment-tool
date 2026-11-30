// Email templates. Each role has the built-in templates (sent by the tool's own
// triggers) plus any templates Kat creates. Placeholders are filled from the
// candidate's record; an email is never sent with a placeholder left unfilled.

export const BUILT_IN_KEYS = [
  "confirmation",
  "prescreenRejection",
  "cvRejection",
  "round1Invite",
  // Round 1 scheduled by the organiser instead of self-booking (Kat, 30 Nov 2026).
  "round1ScheduledInvite",
  "round1Reminder",
  "round1Rejection",
  // Round 2 is in person: the organiser picks a time using the panel's calendar availability and
  // the tool sends this invite (Kat, 30 Nov 2026; replaces "no Round 2 invite template").
  "round2Invite",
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
  { key: "duration", description: "Interview length, e.g. 1 hour 30 minutes" },
  { key: "location", description: "Where the interview takes place" },
  { key: "feedback", description: "Kat's feedback (Round 2 rejection)" },
];

const SIGN_OFF = "Best wishes,\n\nThe STL Partners recruitment team";

const KAT_SIGN_OFF = "Kind regards\n\nKat Isles\n\nHead of HR, STL Partners";

/** The body of Kat's first stage invite after the opening paragraph. */
const ROUND1_DETAILS = (location: string) => `Key things to know:

Location: ${location}
If you have not used Teams before, we would recommend trying to log in at least 10 minutes beforehand to ensure the platform works.

Format (1 hour interview):
Short CV/motivation interview followed by a case study interview.

Preparation:
The case study interview will be a typical consulting case study, similar examples can easily be found online.  Please do try practice these as it will put you in a much better position!

If you could confirm your attendance ASAP, that would be great and if you have any further questions please do not hesitate to get in touch.

If you require any reasonable adjustments to be made during the interview process due to disability please let us know in advance.

${KAT_SIGN_OFF}`;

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
  // Kat's first stage invite for Graduate Consultant (30 Nov 2026), in two versions: one with the
  // time the organiser booked, and one with the candidate's booking link for self-booking (phase 3).
  round1Invite: {
    name: "Round 1 invite with booking link (self-booking)",
    subject: "First stage interview: {{roleTitle}} at STL Partners",
    body: `Hi {{firstName}}

We are delighted to invite you to a first stage interview, which will be conducted remotely using Teams. Please choose a time that suits you using your private booking link:

{{bookingLink}}

${ROUND1_DETAILS("Microsoft Teams (the link will be in your calendar invite once you've booked)")}`,
  },
  round1ScheduledInvite: {
    name: "Round 1 interview invite (scheduled by us)",
    subject: "First stage interview: {{roleTitle}} at STL Partners",
    body: `Hi {{firstName}}

We are delighted to invite you to a first stage interview on {{interviewDate}} at {{interviewTime}} (UK time). Please find details below, which will be conducted remotely using Teams.

${ROUND1_DETAILS("{{location}}")}`,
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
  // Kat's final stage invite for Graduate Consultant (30 Nov 2026). The date and time lines are added
  // so the scheduler can fill them in; the address is the scheduler's Location field.
  round2Invite: {
    name: "Round 2 interview invite (final stage)",
    subject: "Final stage interview: {{roleTitle}} at STL Partners",
    body: `Hi {{firstName}}

Thank you for your time in Round 1. Congratulations we are delighted to inform you that we wish to invite you to a final stage interview.

Key things to know:

Date and time:

{{interviewDate}} at {{interviewTime}} (UK time)

Location:

We would love to meet you in person at our offices. Our address is: {{location}}. Please do let us know if this will not be possible and we can add a Microsoft Teams link

Format (1.5 hour interview):

Presentation interview (45 mins)

Meet HR (15 mins)

CV interview: motivation and competencies (30 mins)

Preparation:

The presentation task briefing can be found attached.

Please can you also bring your original right to work in the UK documentation with you to the interview and a photocopy will be taken.

We look forward to meeting you! Just so you know, we generally have a smart casual dress code in the office. You don't need to worry about wearing a suit, blazer, tie, etc. It's up to you!

We also cover travel expenses to and from the interview.

If you could confirm your attendance ASAP, that would be great, and if you have any further questions, please do not hesitate to get in touch.

Kind regards

Kat Isles

Head of HR, STL Partners`,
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
