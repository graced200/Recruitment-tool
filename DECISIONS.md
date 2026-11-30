# Decisions

Order of precedence: the **cohesion brief** (one shared experience), then these decisions, then the
*Recruitment tool – build specification*.

## Still in force

| Topic | Decision |
|---|---|
| Round 1 minimum notice | 2 **working** days between booking and interview (weekends excluded; UK bank holidays should also be excluded) |
| Masters graded Pass | Rejected at pre-screening, even when the first degree would pass on its own ("below Merit" in the brief) |
| University not on the job's list | Held for review; never auto-rejected (also in the brief) |
| CV redaction format | The redacted copy is plain text extracted from the CV, not a blacked-out PDF. Kat or the hiring manager checks and edits it before releasing it to the screener |
| Custom templates | Sent by hand from a candidate's record; an email won't send while any placeholder in it has nothing to fill it |
| Round 2 | In person; scheduled outside the tool; Kat records the date and time in the tool (also in the brief). No Round 2 invite template |
| Candidates tab (Kat, 30 Nov 2026) | Adds a fifth top tab, **Jobs \| Candidates \| Settings \| Reports \| HR information**, changing the brief's fixed list. Shown to admins only: a name search would get round blind scoring, so hiring managers, screeners and interviewers don't see it. Search by name or email; each person has one profile showing all their applications (any job, including reapplications), contact details, CVs and every email sent from careers@ |
| Matching applications to a person | Same email address, ignoring capitals and spaces, joins the same profile automatically. Kat can merge two profiles (same person, different email) and undo it with "Not the same person" on an application. Possible matches (same name or phone) are suggested, never merged automatically. Merges and splits are logged |
| Profiles and deletion | Each application keeps its own 6-month deletion clock. The profile holds no personal details itself; a deleted application is unlinked from it, and a profile with no applications left is removed. So once an application is deleted, the tool can't show that the person applied before. Kat confirmed on 30 Nov 2026 that the retention policy stands: no "previously applied" marker is kept after deletion |
| Correspondence both ways (Kat, 30 Nov 2026) | A candidate's correspondence shows emails in both directions. Emails received at careers@ are filed with the application whose email address matches the sender (ignoring capitals); if the person has several, the one whose job title is in the subject, otherwise the newest. Unmatched ones wait in HR information › Inbox for Kat to file or discard. In this mockup received emails are simulated from the Inbox; once the careers@ mailbox is connected (phase 5) it feeds the same filing. Brings forward part of phase 3's "filing candidate replies" |
| Logging emails sent outside the tool | Kat or the hiring manager can log an email sent to or received from a candidate outside the tool (for example a Round 2 invite sent from Outlook, since Round 2 is scheduled outside the tool). Logged emails are marked as such and audited. Once the mailbox is connected, anything sent from careers@ is captured automatically, so logging is only needed for other mailboxes |
| Retention of received emails | Received emails follow their application's 6-month clock and are removed when it's deleted, and are included in subject access exports. Emails nobody files are deleted 6 months after they arrive |
| "Also applied" note | An application's full record lists the same person's other held applications. A hiring manager sees only the ones for jobs they manage |
| Spotting an adjustments reply | Every reply to the candidate's Round 1 invite email is filed as their adjustments response (matched by email thread). Both assigned interviewers see it; Kat can edit or clear it (phase 3) |

## Interpretations made while applying the brief

| Topic | Decision |
|---|---|
| Who can open an application in Round 1 and Round 2 | Kat, the hiring manager and the candidate's assigned interviewers. Everyone else sees the stage list and, under the visibility rules, the scores and rankings, but not the application itself |
| Anonymised ID | "Candidate 014": a number per job, in order of application |
| Graduation date | Asked as a month and year; compared against the month of the job's latest acceptable graduation date |
| Equal opportunities consent | Answers are saved only if the candidate ticks the separate consent box; otherwise they're discarded |
| Fixed vs changeable job settings | Status, closing date and latest graduation date can change at any time (logged). Everything else is fixed once applications open (kick-off date reached, or first application received) |
| Removing a job | Only possible with no applications; otherwise set it to Archived, so its data follows the retention rules |
| Progressing to Round 1 | Doesn't send the Round 1 invite until Round 1 booking is built (phase 3), because the invite needs the candidate's booking link |
| Deletion method | Anonymisation: identity, application, documents, comments, emails and audit entries about the candidate are removed; stage, outcome and dates stay for anonymised totals. The equal opportunities answers stay, linked only to the anonymised row |
| Equal opportunities report | Counts below 5 are shown as "<5" so nobody can be identified |
| Reminders | Checked hourly by the worker; each person gets at most one email per 24 hours |

## Superseded by the brief

- Screener decides interview/reject and that moves the candidate → scorers only recommend; Kat or the hiring manager decides.
- 24-hour delay on rejection emails, with a cancel window → pre-screen rejections wait for Kat's daily confirmation; other rejections send when Kat clicks Reject.
- Screeners see a reference like "C-72SW" → "Candidate 014".
- Role owner with admin rights except EO → hiring manager, one per job, chosen by Kat, with the same rights for that job except EO, the audit log and legal holds.
- Each person sees only their assigned roles → everyone sees every job, with counts and rankings under the visibility rules.
- "Round 1 booked" and the fixed status list → configurable stages per job, with outcomes Active, Rejected, Withdrawn, On hold.
