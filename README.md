# STL recruitment tool

STL Partners' in-house recruitment tool for the Graduate Consultant role, built from
*Recruitment tool – build specification* (11 Nov 2026). Spec clarifications are in
[DECISIONS.md](DECISIONS.md).

## Status: Phase 1

Built: role and cycle setup, the application form, the confirmation email, the pre-screen,
and Kat's review queue (pre-screen checks with reasons, overrides, manual checks, scheduled
rejection emails that can be cancelled within 24 hours, and an audit history).

Not yet built: sign-in and access rules (phase 2), CV redaction and screening (phase 2),
Round 1 scheduling (phase 3), scoring (phase 4), and the live Microsoft 365 connection,
data retention and launch (phase 5).

## Running it

Needs Node.js (installed per-user in `%LOCALAPPDATA%\Programs\nodejs`).

```
npm install
copy .env.example .env      # then set FILE_ENCRYPTION_KEY
npm run db:reset            # creates the database and seeds the demo data
npm run dev                 # http://localhost:3000
npm run worker              # sends scheduled emails when due (separate terminal)
npm test                    # pre-screen unit tests and phase 1 scenarios
```

- Application form: http://localhost:3000/apply/graduate-consultant-2027
- Kat's review queue: http://localhost:3000/admin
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

## Placeholders to replace before launch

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
- Admin pages have no sign-in until phase 2. They are only served when
  `ALLOW_UNAUTHENTICATED_ADMIN=true`, and never when `APP_ENV=live`.
