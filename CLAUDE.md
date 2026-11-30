# Handover: STL recruitment tool

Claude Code reads this file automatically. It holds the scoping context behind the build, so
anyone picking the project up can make changes without the original conversation.

## What this is

STL Partners' in-house recruitment tool for the Graduate Consultant role (and other jobs later):
online application, pre-screen, CV screening, Round 1 and Round 2 scoring, and offer. Kat is the
HR admin and the main user. It is a **working mockup**: real enough to test with staff, but not yet
connected to Microsoft 365 or hosted for live use.

## Scoping documents (in `docs/`)

| File | What it is |
|---|---|
| `docs/build-specification.docx` | The original *Recruitment tool – build specification* (updated version). Phases 1–2 were built from it |
| `docs/cohesion-brief.md` | The finalised *cohesion brief*: rework so every user gets one shared layout, with permissions only hiding records, fields and actions. **This is the current source of truth** |
| `docs/brief-contradictions.md` | 40 contradictions found between an earlier draft of the brief, the spec and the build. Grace resolved them, and the answers are written into the finalised brief. Kept for background only |
| `DECISIONS.md` | Decisions made during the build on top of the documents, and what the brief superseded |
| `README.md` | What's built, how to run it, acceptance checks and placeholders |

**Order of precedence:** cohesion brief, then `DECISIONS.md`, then the build specification.
Anything the brief doesn't mention stays as specified and built. When asked for a change that
conflicts with these documents, point out the conflict before building it, and record any new
decision in `DECISIONS.md`.

## Key points from scoping

- **One shared experience.** Same tabs for everyone (Jobs | Candidates | Calendar | Settings | Reports |
  HR information); permissions decide what appears inside them. All permission rules live in
  `src/lib/access.ts`. Candidates (admin-only profiles across jobs, `src/lib/people.ts`) was added
  after the brief; see `DECISIONS.md`.
- **Netlify test site and the schema:** the `Person` table and `Candidate.personId`/`emailKey` were
  added for Candidates, and `EmailLog` gained `direction`, `source`, `loggedBy` and an optional
  `candidateId` for received and logged emails (`src/lib/mail/inbox.ts`), plus `kind`, `stage`,
  `interviewAt`, `durationMin` and `invitedJson` for interview invites. The Neon database needs `prisma db push` before deploying this change;
  existing applications are linked to profiles automatically the first time the Candidates tab loads.
- **Roles:** Kat (HR admin), one hiring manager per job (Kat's backup for that job, except equal
  opportunities data, the audit log and legal holds), screeners (need Kat's "permission to
  screen"), interviewers, and all other staff. One person can hold several roles.
- **Scorers recommend; Kat or the hiring manager decides.** Reject / Recommend / Strong recommend,
  then Progress or Reject by Kat or the hiring manager.
- **Blind scoring and release:** see the visibility rules in the brief and `tests/acceptance.test.ts`.
- **Pre-screen:** failures wait in "Pending auto-rejection" for Kat's daily confirmation; unlisted
  universities and unclear grades are held for review, never auto-rejected; a masters graded Pass
  is rejected; the manual check is a required step before CV screening.
- **Round 1:** the organiser can schedule it like Round 2 (seeing calendars, booking over focus time),
  or candidates book their own slot (phase 3) with at least 2 working days' notice, offered only
  times when their whole panel is free (`round1Offer` in `src/lib/interviews.ts`).
- **Round 2 is in person.** The organiser (Kat or the hiring manager) schedules it in the tool using
  the panel's calendars (the organiser sees entry subjects, except Private ones, and can book over
  movable ones like focus time after checking) and sends the "Round 2 interview invite" template (or one of Kat's
  own); interviewers get a calendar invite (`src/lib/interviews.ts`, `src/lib/calendar.ts`; mock
  calendars until Microsoft 365). This replaced the brief's "outside the tool"; see `DECISIONS.md`.
- **Who sees emails:** Kat, the hiring manager and the candidate's interview panel see that job's
  correspondence (`canSeeCorrespondence` in `src/lib/access.ts`).
- **Emails** all come from careers@stlpartners.com. In this mockup they go to a mock outbox
  (HR information › Outbox), never to real people.
- **Data protection:** 6-month deletion by anonymisation, legal hold, subject access export,
  correction and erasure; equal opportunities answers stored separately and only with consent.
- All times are Europe/London.

## Rules to keep to

- **Made-up data only** outside a live deployment. Never put real candidate details in the demo
  data, tests or the Netlify test site.
- **Live data must be hosted in the UK.** The Netlify test site is acceptable only because it holds
  made-up data.
- **Never commit secrets.** `.env` and `.env.netlify` are gitignored; `.env.example` shows the
  variable names with no values.
- Keep the tests passing (`npm test`) and types clean (`npm run typecheck`) after each change.

## Still waiting on (placeholders in the build)

- Scoring framework workbook: Round 1 and Round 2 criteria and descriptors, and the full university list.
- Kat's final equal opportunities questions.
- The final candidate privacy notice.
- Pre-screen rejection wording.

## What's next

- **Phase 3:** Round 1 self-booking (private link, Outlook free/busy, Teams invite, booking
  reminder, "Withdrawn – no response"), and spotting the adjustments reply. Filing received emails
  against candidates is already built (`src/lib/mail/inbox.ts`, HR information › Inbox); it waits
  on the careers@ mailbox connection to receive real email.
- **Phase 5:** Microsoft 365 sign-in (Entra) and mail (sending from careers@ and receiving into the
  tool: all candidate email goes through careers@ and is held in the tool), UK hosting, backups.

## Working on it

- Run locally: see "Running it" in `README.md`. Local development uses SQLite and made-up demo
  people (Kat, Hana, Sam, Alex, Jo, Dana, Nico); sign in at `/signin` by picking one.
- `npm run db:reset` restores the demo data.
- **Netlify test site:** a password-protected copy with made-up data, using a Neon PostgreSQL
  database in London. `npm run build:netlify` converts the schema to PostgreSQL
  (`scripts/use-postgres.mjs`) and builds; `netlify/functions/hourly.mts` runs emails, reminders
  and retention every hour; `src/middleware.ts` adds the site password. Site settings come from a
  local `.env.netlify` (not in git; ask Grace) via `scripts/netlify-set-env.mjs`. When deploying
  with the Netlify CLI, move `.env` out of the folder first, because the Netlify build bundles it.
