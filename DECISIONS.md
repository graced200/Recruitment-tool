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
| Template attachments (Kat, 30 Nov 2026) | Kat or the job's hiring manager can add and remove files on any of a job's email templates at any time (PDF, Word, PowerPoint or Excel, up to 5MB, checked by content, stored encrypted). Every email sent from the template carries the files attached when it's sent; a removed file stops going out, and emails already sent still list what they carried. Deleting a template deletes its files. Templates and their files belong to each job |
| Interview invite wording (Kat, 30 Nov 2026) | Kat's Graduate Consultant first stage and final stage invites are the built-in Round 1 and Round 2 invites, with the date, time and location filled in by the scheduler. The final stage invite mentions the attached presentation briefing: attach it to the template before sending |
| Editing an invite before sending (Kat, 3 Dec 2026) | The scheduling page shows the chosen invite's subject and message so the organiser can change them for that candidate before sending. The saved template stays as it is, and a link opens it for changes that apply to everyone. Placeholders are still filled in, unknown ones are refused, and the audit log notes when the wording was edited. Attachments always come from the saved template |
| Round 2 scheduling (Kat, 30 Nov 2026) | In person. The organiser (Kat or the hiring manager) schedules it in the tool: picks the interviewers (the candidate's panel is ticked, others can be added), sees when they're all free from their calendars, picks a time, chooses an invite template (the built-in "Round 2 interview invite" or one of Kat's own) and sends. The candidate gets the invite from careers@; each interviewer gets a calendar invite. The date can still be recorded by hand if it was arranged another way. **Replaces the brief's "scheduled outside the tool, no Round 2 invite template"** |
| Round 1 booking (Kat, 30 Nov 2026) | Two options. The organiser (Kat or the hiring manager) can schedule Round 1 themselves exactly like Round 2, seeing the two interviewers' calendars and booking over movable entries such as focus time, using the built-in "Round 1 interview invite (scheduled by us)" template (Microsoft Teams) or one of Kat's own. Or the candidate books their own slot (phase 3), offered only times when their whole panel is free, at least 2 working days ahead; the scheduling page shows those times too. The 2-working-day notice applies to self-booking, not to the organiser |
| Calendars (Kat, 30 Nov 2026) | The organiser (Kat or the hiring manager) sees what's in each interviewer's calendar on the scheduling screen, so they can judge whether something like focus time or reading a report could move. Entries marked Private in Outlook show only as "Private appointment". Nobody else sees calendar details, and candidates only ever see free times. Something movable can be booked over once the organiser ticks that they've checked with the person (logged in the audit log); out of office and other interviews can't be. Working hours 09:00 to 17:30, Monday to Friday, UK time. In this mockup calendars are made up; with Microsoft 365 (phase 5) they come from Outlook, which needs read access to staff calendars (an IT decision, and staff should be told), and the calendar invite is an Outlook event |
| Who sees a candidate's emails | Kat, the hiring manager, and the interviewers on the candidate's Round 1 or Round 2 panel (not after flagging a conflict of interest) see all emails about that job, in both directions, including interview invites with who was invited. Never emails about the person's other applications; screeners don't see them, so CV screening stays blind |
| Candidates tab (Kat, 30 Nov 2026) | Adds a fifth top tab, **Jobs \| Candidates \| Settings \| Reports \| HR information**, changing the brief's fixed list. Shown to admins only: a name search would get round blind scoring, so hiring managers, screeners and interviewers don't see it. Search by name or email; each person has one profile showing all their applications (any job, including reapplications), contact details, CVs and every email sent from careers@ |
| Calendar tab (Kat, 30 Nov 2026) | A sixth top tab, **Jobs | Candidates | Calendar | Settings | Reports | HR information**, like Workable's work calendar: week and month views with a row per colleague, showing out of office, calendar entries and the interviews scheduled in the tool (click an interview to open the candidate). Everyone gets the tab. Kat and hiring managers see every colleague's calendar (they organise interviews); everyone else sees only their own. Private entries show only as "Private appointment". An interview shows the candidate's name only to the people invited and to Kat or that job's hiring manager. Calendars come from Outlook once Microsoft 365 is connected (phase 5); made up until then |
| Matching applications to a person | Same email address, ignoring capitals and spaces, joins the same profile automatically. Kat can merge two profiles (same person, different email) and undo it with "Not the same person" on an application. Possible matches (same name or phone) are suggested, never merged automatically. Merges and splits are logged |
| Profiles and deletion | Each application keeps its own 6-month deletion clock. The profile holds no personal details itself; a deleted application is unlinked from it, and a profile with no applications left is removed. So once an application is deleted, the tool can't show that the person applied before. Kat confirmed on 30 Nov 2026 that the retention policy stands: no "previously applied" marker is kept after deletion |
| Correspondence both ways (Kat, 30 Nov 2026) | A candidate's correspondence shows emails in both directions. Emails received at careers@ are filed with the application whose email address matches the sender (ignoring capitals); if the person has several, the one whose job title is in the subject, otherwise the newest. Unmatched ones wait in HR information › Inbox for Kat to file or discard. In this mockup received emails are simulated from the Inbox; once the careers@ mailbox is connected (phase 5) it feeds the same filing. Brings forward part of phase 3's "filing candidate replies" |
| Logging emails sent outside the tool | Kat or the hiring manager can log an email sent to or received from a candidate outside the tool (for example something sent from their own mailbox). Logged emails are marked as such and audited. Once the mailbox is connected, anything sent from careers@ is captured automatically, so logging is only needed for other mailboxes |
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
