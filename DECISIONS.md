# Spec clarifications

Decisions taken on top of *Recruitment tool – build specification* (11 Nov 2026). Where these differ from the spec, these win.

| Topic | Decision |
|---|---|
| Round 1 minimum notice | 2 **working** days between booking and interview (weekends excluded; UK bank holidays should also be excluded) |
| Status label | "Round 1 booked" everywhere (spec section on booking and test 13 said "R1 booked") |
| Masters graded Pass | Auto-reject, even when the first degree would pass on its own (confirmed) |
| University not on the cycle's list | Held for Kat's review only; never triggers the top-tier auto-reject |
| CV redaction format | The redacted copy is plain text extracted from the CV, not a blacked-out PDF. Kat checks and edits it before release |
| Screener sees candidates as | A reference number (e.g. C-72SW), never a name |
| Role owner | Linked to staff accounts (set on the Staff page), not free text |
| Reopening a CV screening score | Also undoes its decision: the candidate goes back to CV screening and any pending rejection email is cancelled |
| Custom templates | Kat sends them by hand from a candidate's record; an email won't send while any placeholder in it has nothing to fill it |
| Round 2 format and scheduling | In person. Kat schedules Round 2 and sends the invite **outside the tool** (her own diary checks, Outlook invites, email). In the tool she records the date and time on the candidate's record, which sets the status to "Round 2 scheduled". The tool doesn't book interviewers' diaries or send a Round 2 invite, so test scenarios 20–21 in the updated spec no longer apply. This reverses the updated spec's "Round 2 scheduling is in the tool" |
| Spotting an adjustments reply | Every reply to the candidate's Round 1 invite email is filed as their adjustments response (matched by email thread, not by wording). Both assigned interviewers see it; Kat can edit or clear it |
