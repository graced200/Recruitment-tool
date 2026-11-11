# STL recruitment tool

STL Partners' in-house recruitment tool for the Graduate Consultant role, built from
*Recruitment tool – build specification* (11 Nov 2026). Spec clarifications are in
[DECISIONS.md](DECISIONS.md).

## Status: Phases 1 and 2

**Phase 1**: role and cycle setup, the application form, the confirmation email, the pre-screen,
and Kat's review queue (pre-screen checks with reasons, overrides, manual checks, scheduled
rejection emails that can be cancelled within 24 hours, and an audit history).

**Phase 2**: staff sign-in (mock until Microsoft 365 is approved), access rules, CV redaction,
CV screening and scoring, and CV screening rejections with the 24-hour delay. Also from the
updated spec: Kat can create her own email templates, with placeholders for round, date and
time, booking link, format and interviewers; and the Round 1 invite asks about adjustments.

Not yet built: Round 1 scheduling, adjustments replies and recording Round 2 dates (phase 3), interview scoring and
ranked lists (phase 4), and the live Microsoft 365 connection, data retention and launch (phase 5).

## Running it

Needs Node.js (installed per-user in `%LOCALAPPDATA%\Programs\nodejs`).

```
npm install
copy .env.example .env      # then set FILE_ENCRYPTION_KEY and SESSION_SECRET
npm run db:reset            # creates the database and seeds the demo data
npm run dev                 # http://localhost:3000
npm run worker              # sends scheduled emails when due (separate terminal)
npm test                    # unit tests and the phase 1–2 scenarios
```

- Application form: http://localhost:3000/apply/graduate-consultant-2027
- Staff sign-in: http://localhost:3000/signin (development: pick a made-up user)
- Kat's review queue: http://localhost:3000/admin
- A screener's list: http://localhost:3000/screen
- Emails the tool "sent": http://localhost:3000/admin/outbox (mock; nothing leaves the computer)

## Phase 1 test plan

| # | Scenario | Result |
|---|---|---|
| 1 | Demo "pass" candidate (2:1 Leicester, top-tier masters at LSE) | Pass (automated test) |
| 2 | Demo "auto-reject" candidate (2:2, start Sep 2027) | Pass (automated test) |
| 3 | Demo "review" candidate (French grade 15.2/20) | Pass (automated test) |
| 4 | No right to work in the UK | Pass (automated test) |
| 5 | GPA 3.5 out of 5.0 | Pass (automated test) |
| 6 | Written answer outside its word limit, or blank | Pass (automated test, and checked in the browser) |
| 7 | Kat cancels a scheduled rejection within 24 hours | Pass (automated test, and checked in the browser) |

## Phase 2 test plan

| # | Scenario | Result |
|---|---|---|
| 8 | Screener opens an assigned candidate | Pass (automated test, and checked in the browser) |
| 9 | Screener opens an unassigned candidate, or another role | Pass (automated test, and checked in the browser) |
| 10 | Screener submits a CV score | Pass (automated test, and checked in the browser) |

#17 (blind scoring) is also covered by an automated test of the access rule; its full check comes with interview scoring in phase 4.

## Placeholders to replace before launch

- **CV screening criteria**: the four CV skills and the descriptors for every score should come
  from the scoring framework workbook (`src/lib/criteria.ts`). The structure (4 × 1–3, writing
  and fit 1–4, total 20) follows the spec; the wording is a placeholder.

- **University list**: the 28 UK universities and QS top 50 should come from the scoring
  framework workbook. The current list is public Russell Group data, a best guess at the
  four other UK top-20 universities, and a partial, unverified QS list (`src/lib/universities.ts`).
- **Equal opportunities questions**: should be Kat's current set (`src/lib/formOptions.ts`).
- **Pre-screen rejection wording**: should be the demo's wording, signed from STL Partners
  (`src/lib/mail/templates.ts`).
- **Careers email address**: `careers@stlpartners.com` is assumed (`CAREERS_FROM_ADDRESS`).
- **Candidate privacy notice**: the form links to it but it doesn't exist yet.

## Technical notes

- Next.js + TypeScript + Prisma. SQLite locally; the target is PostgreSQL on Azure UK South
  (change the provider in `prisma/schema.prisma`).
- The pre-screen (`src/lib/prescreen.ts`) is a pure function of the answers and cycle
  settings. Every threshold is a setting (`src/lib/settings.ts`).
- All times are Europe/London (`src/lib/dates.ts`).
- The email log is also the queue; `scripts/worker.ts` sends anything due.
- Equal opportunities answers are stored in their own table, linked only by a random reference.
- CVs are stored encrypted (AES-256-GCM).
- Access rules are in one file (`src/lib/access.ts`). Sign-in is a signed, httpOnly session
  cookie; development sign-in (`AUTH_MODE=mock`) is refused when `APP_ENV=live`.
- CV redaction extracts the CV's text and redacts it into a plain-text copy, which Kat checks
  and can edit before releasing it to the screener. A text copy can't leak anything hidden
  under a black box, but it loses the CV's layout. Scanned PDFs and old .doc files can't be
  read automatically, so Kat pastes their text in by hand.
