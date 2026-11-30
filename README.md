# STL recruitment tool

STL Partners' in-house recruitment tool, from application to offer. Built from the
*Recruitment tool – build specification* and reworked to the *cohesion brief* (one shared
experience). Where they differ, the brief wins. Decisions on top of both are in
[DECISIONS.md](DECISIONS.md). Both scoping documents are in [docs/](docs/), and
[CLAUDE.md](CLAUDE.md) is a handover summary for anyone picking the project up.

## What's built

**One shared experience.** Every signed-in user gets the same layout and navigation:
**Jobs | Candidates | Calendar | Settings | Reports | HR information**. Permissions only hide what a person has no
right to see (Candidates is for admins; Reports and HR information are for Kat and hiring managers).

- **Jobs:** a tile per Open, Interviewing or Closed job. Inside a job, the stage tabs come from the
  job's own configurable pipeline (Graduate Consultant: All › Pre-screening › CV screening ›
  Round 1 › Round 2 › Offer).
  - **All / Pre-screening:** candidate rows for Kat and the hiring manager, headline counts for
    everyone else. Pre-screening has four views: Pending auto-rejection (Kat's daily batch
    confirmation), Held for review, Awaiting manual check (a required step), Passed.
  - **CV screening, Round 1, Round 2:** candidate list, scoring section (descriptors, guidance
    bands, Reject / Recommend / Strong recommend, comments, conflict-of-interest flag), and a
    rankings view. Names are hidden up to and including CV screening, except from Kat and the
    hiring manager. Kat or the hiring manager clicks Progress or Reject; rejection emails go at
    once. "Release scores now" per round.
  - **Interview scheduling:** on a Round 2 candidate, "Schedule interview" shows what's in the chosen
    interviewers' calendars (made up in this mockup; Private entries hidden) so the organiser can book
    over something movable such as focus time, after checking with the person, then sends the
    invite template to the candidate and calendar invites to the panel. Round 1 works the same way ("Schedule
    interview", Teams invite template), and the same page shows the times the candidate would be
    offered if left to book their own slot (self-booking arrives in phase 3). The candidate's
    panel and the hiring manager see that job's correspondence, including who was invited.
  - **Offer:** a simple list (offer declined, or exported and moved to SafeHR).
- **Candidates (admins only):** search everyone by name or email. One profile per person with all
  their applications across jobs (including reapplications), contact details, CVs and their correspondence
  in both directions (emails sent from careers@, replies received there, and emails logged by hand). Same email joins one profile automatically; Kat can merge profiles or split
  an application off. Each application still deletes on its own 6-month clock. Demo: Amira Shah
  (two jobs, one profile) and Ella Novak (two emails, two profiles to merge).
- **Calendar:** week and month views of colleagues' calendars (out of office, calendar entries,
  interviews scheduled in the tool), like Workable's work calendar. Kat and hiring managers see
  everyone; others see their own. Made-up calendars until Microsoft 365 is connected.
- **Settings:** personal notification settings.
- **Reports:** pipeline per job (reached, pass rates, time per stage); equal opportunities section
  for Kat only, with small numbers suppressed.
- **HR information:** jobs (status, closing date, latest graduation date, hiring manager, stages,
  eligibility settings, criteria, email templates), people (screening permission, invites, access),
  email templates with attached files (e.g. the presentation briefing), the privacy notice text, the audit log (Kat), the Inbox of emails received at careers@ (Kat; simulated in this mockup), the mock outbox (Kat), and the full candidate
  record (export, legal hold, correction, deletion).
- **Data protection:** 6-month automatic deletion (anonymisation) with legal hold, subject access
  export, correction and erasure, separate equal opportunities storage with explicit consent.
- **Reminders:** one daily email per scorer listing every candidate they still need to score.

**Not built yet (phase 3):** Round 1 self-booking (private link, Outlook free/busy, Teams invite,
reminder, "Withdrawn – no response"), and spotting the adjustments reply to the Round 1 invite.
Received emails are filed against candidates already, but arrive only through the Inbox's simulate form
until the careers@ mailbox is connected. Until then, progressing someone to Round 1 doesn't send the Round 1 invite, because
it needs the booking link. **Phase 5:** Microsoft 365 sign-in and mail, UK hosting, backups.

## Running it

Needs Node.js (installed per-user in `%LOCALAPPDATA%\Programs\nodejs`).

```
npm install
copy .env.example .env      # then set FILE_ENCRYPTION_KEY and SESSION_SECRET
npm run db:reset            # creates the database and seeds the demo data
npm run dev                 # http://localhost:3000
npm run worker              # scheduled emails, reminders and retention (separate terminal)
npm test
```

- Staff sign-in: http://localhost:3000/signin (development: pick a made-up person)
- Application form: http://localhost:3000/apply/graduate-consultant-2027

The demo data has someone for each acceptance check in the brief: **Kat** (HR admin),
**Hana** (hiring manager, Graduate Consultant), **Sam** (screener), **Alex** (Round 1
interviewer), **Nico** (no assignments), plus **Jo** (interviewer on one job, hiring manager on
another) and **Dana** (director).

## Acceptance checks (from the brief)

All automated in `tests/acceptance.test.ts`, and checked by hand in the browser for each person:

| Person | Top tabs | All / Pre-screening | Names or IDs | Can open and score | Scores and rankings |
|---|---|---|---|---|---|
| Kat | All four | Every candidate | Names | Everything | Everything |
| Hiring manager | All four (HR information scoped, no audit log or EO) | Every candidate | Names | Everything for their job | Everything |
| Screener | Jobs, Settings | Counts only | IDs to CV screening | Their own released CV candidates | CV ranking live; rounds after all in |
| Round 1 interviewer | Jobs, Settings | Counts only | IDs to CV screening, names from Round 1 | Their Round 1 candidates | Other scores for a candidate once theirs is in |
| No assignments | Jobs, Settings | Counts only | IDs to CV screening, names from Round 1 | Nothing | CV ranking live; progress count until all in |

## Placeholders to replace before launch

- **Round 1 and Round 2 criteria:** names and descriptors are placeholders until the scoring
  framework workbook arrives (the CV screening criteria are from STL's document).
- **University list:** from the workbook; currently public Russell Group data plus a partial QS list.
- **Equal opportunities questions:** Kat's final list.
- **Privacy notice:** placeholder text, editable in HR information › Privacy notice.
- **Pre-screen rejection wording.**

## Technical notes

- Next.js + TypeScript + Prisma. SQLite locally; the target is PostgreSQL hosted in the UK.
- Permissions are in one file, `src/lib/access.ts`. Stage moves are in `src/lib/pipeline.ts`;
  scoring, conflicts, release and rankings in `src/lib/screening.ts`; retention, legal hold and
  erasure in `src/lib/retention.ts`.
- The pre-screen (`src/lib/prescreen.ts`) is a pure function of the answers and job settings.
- All times are Europe/London. CVs are stored encrypted (AES-256-GCM).
