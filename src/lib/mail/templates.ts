// Default email templates. Editable per role (stored on Role.templatesJson).
// Placeholders: {{firstName}}, {{lastName}}, {{roleTitle}}.

export type TemplateKey =
  | "confirmation"
  | "prescreenRejection"
  | "cvRejection"
  | "round1Invite"
  | "round1Reminder"
  | "round1Rejection"
  | "round2Rejection";

export type EmailTemplate = { subject: string; body: string };
export type EmailTemplates = Record<TemplateKey, EmailTemplate>;

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  confirmation: "Application confirmation",
  prescreenRejection: "Pre-screen rejection",
  cvRejection: "CV screening rejection",
  round1Invite: "Round 1 invite with booking link",
  round1Reminder: "Round 1 booking reminder",
  round1Rejection: "Round 1 rejection",
  round2Rejection: "Round 2 rejection with feedback",
};

const SIGN_OFF = "Best wishes,\n\nThe STL Partners recruitment team";

// The pre-screen rejection wording should match the careers demo, signed from STL Partners.
// The demo wasn't supplied, so this is placeholder wording to be replaced.
export const DEFAULT_TEMPLATES: EmailTemplates = {
  confirmation: {
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for applying for the {{roleTitle}} role at STL Partners. We have received your application and will be in touch once we have reviewed it.\n\n${SIGN_OFF}`,
  },
  prescreenRejection: {
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for your interest in the {{roleTitle}} role at STL Partners and for the time you took to apply.\n\nWe have reviewed your application against the requirements for this role and, unfortunately, we will not be taking it further on this occasion.\n\nWe wish you every success in your search.\n\n${SIGN_OFF}`,
  },
  cvRejection: {
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for applying for the {{roleTitle}} role at STL Partners. After careful review of your CV and written answers, we will not be inviting you to interview on this occasion.\n\nWe wish you every success in your search.\n\n${SIGN_OFF}`,
  },
  round1Invite: {
    subject: "Interview invitation: {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nWe would like to invite you to a first-round interview for the {{roleTitle}} role. Please book a 1-hour slot using your private link within 3 days:\n\n{{bookingLink}}\n\n${SIGN_OFF}`,
  },
  round1Reminder: {
    subject: "Reminder: book your interview for {{roleTitle}}",
    body: `Dear {{firstName}},\n\nA reminder to book your first-round interview using your private link:\n\n{{bookingLink}}\n\n${SIGN_OFF}`,
  },
  round1Rejection: {
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for interviewing for the {{roleTitle}} role. Unfortunately, we will not be progressing your application on this occasion.\n\n${SIGN_OFF}`,
  },
  round2Rejection: {
    subject: "Your application for {{roleTitle}} at STL Partners",
    body: `Dear {{firstName}},\n\nThank you for taking part in the final round for the {{roleTitle}} role. Unfortunately, we will not be making you an offer on this occasion.\n\n{{feedback}}\n\n${SIGN_OFF}`,
  },
};

export function renderTemplate(t: EmailTemplate, vars: Record<string, string>): EmailTemplate {
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => vars[k] ?? m);
  return { subject: fill(t.subject), body: fill(t.body) };
}

export function parseTemplates(json: string): EmailTemplates {
  return { ...DEFAULT_TEMPLATES, ...(JSON.parse(json) as Partial<EmailTemplates>) };
}
