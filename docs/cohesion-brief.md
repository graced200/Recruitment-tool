# Brief: STL recruitment tool, revised build (one shared experience)

## How to use this brief
Rework the existing build (Phases 1–2); don't start again. Where this brief and the build specification or DECISIONS.md disagree, this brief wins. Anything this brief doesn't mention stays as specified and built.

## Goal
The current mockup feels like different users get different versions of the tool. Rework it so every user sees the same layout, navigation and views. Permissions control which records, fields and actions appear inside those views; they do not change the structure of the app.

## Roles
- **Kat (HR admin):** full access to everything.
- **Hiring manager:** one per job, assigned by Kat. They are Kat's backup for that job: the same rights as Kat for that job, except equal opportunities (EO) data and the audit log, which stay Kat-only. They also see the job's pipeline reports.
- **Screener:** a team member Kat has given permission to screen CVs. Can only open and score candidates assigned to them.
- **Interviewer:** a team member assigned by Kat to a Round 1 or Round 2 interview. Can only score candidates they were assigned to interview.
- **All users:** everyone with a login.

A person can hold several roles at once (e.g. hiring manager on one job, screener on another).

## Top-level navigation (same for everyone)
Tabs: **Jobs | Settings | Reports | HR information**
- **Jobs:** visible to all users.
- **Settings:** visible to all users; personal settings only (e.g. notifications). No admin settings here.
- **Reports:** visible to Kat and to hiring managers. Hiring managers see pipeline reports for their own jobs only (numbers per stage, pass rates, time per stage). The EO section is visible to Kat only.
- **HR information:** visible to Kat. Hiring managers see it scoped to their own jobs only, without EO data or the audit log. Hidden entirely for everyone else.

## HR information tab
This is the admin area. Kat (and a hiring manager, for their own jobs) can:
- Create, edit and remove job postings, and set each job's stages.
- Set each job's status (Open, Interviewing, Closed, Archived), its closing date and its latest acceptable graduation date. These can be changed mid-round; every change is logged. All other job settings are fixed once applications open.
- Assign one hiring manager per job (Kat only).
- Choose which team members have permission to screen CVs.
- Assign candidates to screeners at CV screening, and interviewers to Round 1 and Round 2.
- Reassign a screener or interviewer (e.g. after a conflict of interest is flagged).
- Move candidates on or out: Progress, Reject, Withdrawn or On hold.
- Check and add to the automatic redaction before a screener sees an application (as built).
- Edit email templates and the candidate privacy notice text.
- Export everything held on one candidate.

Kat only: view EO data, view the audit log, place or remove a legal hold.

## Jobs tab
- Tiles for every job that is Open, Interviewing or Closed. All users can see and click into every tile. Archived jobs are hidden from the tiles.
- Each tile shows the job's status and closing date.
- Inside a job, sub-tabs show the recruitment stages, in the order set for that job. Stages are fully configurable per job (replacing the fixed status list), so Research and other roles can use a different pipeline from the graduate consultant one below.

### Graduate consultant stages
**All > Pre-screening > CV screening > Round 1 (case study) > Round 2 (final) > Offer**

- **All:** everyone who applied.
- **Pre-screening:** where eligibility is checked (rules below). Only candidates who pass move to CV screening.
- **CV screening:** CVs and written answers are scored.
- **Round 1:** case study interview.
- **Round 2:** final round (presentation plus director chat).
- **Offer.**

### All and Pre-screening tabs
- Kat and the job's hiring manager see every candidate, including rejected ones and the reason.
- Everyone else sees headline counts only (applied, passed, rejected and the reasons). No candidate-level rows.
- For Kat and the hiring manager, the Pre-screening tab has four views:
  1. **Pending auto-rejection:** failed an automated check, waiting for Kat's daily confirmation.
  2. **Held for review:** the automated checks couldn't decide (see below).
  3. **Awaiting manual check:** passed the automated checks, waiting for Kat's manual check.
  4. **Passed:** cleared everything; these move to CV screening.

### Pre-screening rules (graduate consultant)
Pre-screening has two steps: automated checks on form answers, then a manual check by Kat. Each rejection records the reason.

**Automated (from the application form):**
- **Right to work:** no right to work in the UK → reject.
- **Availability:** earliest start month more than 3 months after the application close date → reject.
- **Graduation date:** Kat enters a latest acceptable graduation date for each job (STL may run several recruitment rounds a year, each as its own job). The form asks for the candidate's graduation date (or expected date); later than Kat's date → reject. If the field is blank, no graduation check runs for that job.
- **First degree grade:** below 2:1, below 3.3 GPA out of 4.0, or grade not stated → reject. International grades and GPAs on other scales → held for review.
- **University:** first degree and any master's must be from a Russell Group university, a top 20 UK university, or a top 50 worldwide university (most recent rankings for the recruitment year). A university not on the list is never auto-rejected → held for review.
- **Master's exception:** a master's from a qualifying university makes up for a first degree from a non-qualifying university.
- **Master's grade:** below merit → reject. International master's grades → held for review.

**Confirming auto-rejections:** candidates who fail an automated check go to "Pending auto-rejection", not straight to rejected. Once a day Kat reviews the list and confirms them in one batch (with the option to overturn any). The rejection email goes only after she confirms. This replaces the 24-hour delay. No candidate is rejected without a person seeing the decision.

**Manual check (a required step):** Kat reviews the CV and written answers and marks each candidate pass or reject, with a reason, before they move to CV screening. Checks:
- CV over 2 pages (preference is 1 page).
- Wrong company name.
- Poor level of English (incoherent sentences, multiple spelling mistakes).
- Answers on the form don't match the CV (e.g. degree grade or university).

### CV screening, Round 1 and Round 2 tabs
Each has the same three-part layout:
1. **Left sidebar:** list of candidates in this stage.
2. **Scoring section:** where the assigned screener or interviewer scores the selected candidate, with score descriptors visible while scoring.
3. **Rankings view:** a toggle to show candidates ranked by score.

**Identity:**
- Up to and including CV screening, everyone except Kat and the job's hiring manager sees an anonymised ID (e.g. "Candidate 014") instead of the name, and a redacted CV (no name, school/university, email, address; employer names stay visible).
- From Round 1 invite onwards, candidate names are visible to all users.

**CV screening:**
- A candidate must be assigned to a screener before anyone other than Kat or the hiring manager can open their application.
- A screener can open and score only candidates assigned to them.
- Scores, decisions, comments and rankings update live as screeners submit, and are visible to all users.

**Round 1 and Round 2:**
- Only the interviewers assigned to a candidate can score that candidate.
- Once an interviewer has submitted their own score for a candidate, they can see the other scores for that candidate.
- Everyone else (apart from Kat and the hiring manager) sees a progress count only (e.g. "6 of 10 candidates fully scored") until all scores for the round are in.
- Once all scores are in, all users see every score, decision, comment and the rankings, so the team can decide together who moves on.
- Kat (or the hiring manager) has a **"Release scores now"** control per round that makes everything visible straight away (e.g. if an interviewer missed the interview and will never submit). Log who released and when, and show a note on the rankings view that scores were released early.
- Scores lock on submit; only Kat can reopen them.

**Every scoring section (CV screening, Round 1, Round 2) also includes:**
- **Decision:** each scorer picks Reject, Recommend or Strong recommend. Guidance bands are shown as a reference, but the scorer chooses. Scorers only recommend; their decision does not move the candidate.
- **Written comments:** a free-text box, stored verbatim, visible on the same rules as scores. Show a short note by the box that candidates can request a copy of everything held on them, including comments.
- **Conflict of interest:** a "Flag conflict of interest" button, available only before the scorer submits. Flagging stops them scoring that candidate and alerts Kat, who reassigns them. Once a score is submitted, the button is gone.

**Stage decisions:** the rankings view shows each scorer's decision and comments next to their scores. Kat (or the hiring manager) then clicks **Progress** or **Reject** for each candidate at every stage. Progress moves them to the next stage. Reject sends the relevant rejection email at that point, with no further delay, since a person has already made the decision.

**Candidate status:** besides active and rejected, a candidate can be **Withdrawn** (set by Kat, or automatically as "Withdrawn – no response" if they don't book Round 1; see Scheduling) or **On hold**. These are kept separate from rejections in reports.

## Scoring detail per stage (graduate consultant)
In every scoring section, show the descriptor for each score level next to the criterion, and show guidance bands as reference only (no automatic hire/no-hire). Criteria are configurable per job.

### CV screening (one screener, total out of 20)
Source: STL "Pre-screen and screening criteria" document, adapted from cover letter to the two written questions.

**1. Skills box (4 to 12), which becomes the "Work experience & skills" score.** Score each skill 1–3 from the CV:
- 1 = little to no evidence; 2 = some evidence (1–2 evidenced instances); 3 = significant evidence (3+ evidenced instances).
- Skills and example evidence to show alongside each:
  - **Analysis:** spreadsheet modelling, conducting research and analysing findings, synthesising large quantities of information, quantitative analysis, problem solving.
  - **Communication:** public speaking, presenting, teaching, debating, writing skills, negotiation.
  - **Teamwork:** group project, sports team.
  - **Initiative/leadership:** leadership position, project management, active role in uni society/sports team, started own business/society, organising an event.
- Guidance note to show: a skill counts only if it is actively highlighted and evidenced, not inferred (e.g. don't assume research skills because they studied history).
- The tool sums the four skill scores automatically.

**2. Written answers: writing style (1–4)**
- 1: poorly written; major mistakes, or 3+ minor mistakes.
- 2: minor mistakes; generic answers; lacks fluency or poor flow.
- 3: no mistakes and well written, but could be more concise or better structured.
- 4: high level of concise written English, as needed for writing reports.

**3. Written answers: customisation / consulting fit (1–4)**
- 1: refers to the wrong company or industry, or no attempt at customisation.
- 2: credible interest in one of: STL, the telecoms industry, strategy consulting.
- 3: credible interest in at least two of these.
- 4: credible interest in at least two, shown in depth (e.g. references a report, industry trends, good understanding of the company).

**Total = skills (4–12) + writing style (1–4) + customisation (1–4), out of 20.** The ranking view shows the total and the three component scores, plus the screener's decision and comments.

### Round 1 (case study)
- Two interviewers score. Show each interviewer's total, then the average of the two.
- Guidance bands: no hire 19 or below, recommend 20+, strong recommend 27+.

### Round 2 (final)
- Presentation: two interviewers, 5 criteria each scored 1–4 (out of 20), averaged. Bands: recommend 13+, strong 17+.
- Director chat: one director, 5 criteria each scored 1–4 (out of 20). Bands: recommend 14+, strong 17+.
- Combined Round 2 total (presentation average + director chat, out of 40). Bands: recommend 27+, strong 34+. Rank by combined total.

### What each user sees in the rankings view
| | CV screening | Round 1 and 2, before all scores are in | Round 1 and 2, after all scores are in (or released) |
|---|---|---|---|
| Kat and the job's hiring manager | Everything, with names | Everything | Everything |
| Interviewer, for a candidate they've scored | Live ranking (IDs) | All scores for that candidate | Everything |
| Everyone else | Live ranking (IDs) | Progress count only | Everything |

## Application form
- One hosted form per job, on a subdomain of the STL website (the WordPress careers page links to it). Generated when the job is created.
- Fields (as built, plus the graduation date): contact details, CV upload, the two written questions (200–300 and 250–300 words), the pre-screening questions (right to work, earliest start month, graduation date, university and degree grade for first degree and any master's), the optional Adjustments field (shown to Kat), and the optional EO questions.
- The candidate privacy notice is shown before submission, with a separate explicit-consent tickbox for the EO questions. Store the notice text as editable content in HR information, so the final version can be dropped in without a code change. Use placeholder text until then.

## Candidate emails
- All candidate emails are sent from the careers address (careers@stlpartners.com), never from Kat's own inbox, and logged against the candidate so the full email history is visible in the tool. Candidate replies to that address are also filed against the candidate.
- Sending as careers@ needs sender authentication (SPF/DKIM) set up in STL's Microsoft 365 so emails don't land in spam.
- Templates (as built, editable in HR information): application confirmation, pre-screen rejection (after Kat's daily batch confirmation), CV rejection, Round 1 invite (with booking link and a question about adjustments), Round 1 booking reminder, Round 1 rejection, Round 2 rejection with feedback, plus Kat's own templates. No Round 2 invite.
- Round 2 rejection feedback is written by Kat, drawing on the scorers' comments.

## Interview scheduling (as built)
- **Round 1:** the candidate books their own 1-hour Teams interview through a private link, choosing from times when both interviewers are free in Outlook. Rules: Kat sets bookable hours; at least 2 working days' notice; a 3-day deadline to book; one booking reminder; if they still don't book, they're set to "Withdrawn – no response". Every invite has a Teams link. Replies to the invite about adjustments are filed on the candidate's record and shown to both interviewers.
- **Round 2:** Kat schedules outside the tool and records the date in it.

## Reminders
- If a screener or interviewer has an assigned candidate unscored 24 hours after assignment (CV screening) or after the interview (Round 1: booked time; Round 2: date Kat recorded), email them a reminder.
- Repeat every 24 hours until all their assigned candidates are scored, or they flag a conflict and are reassigned.
- One email per person listing all their outstanding candidates, not one per candidate.

## Sign-in
- STL Microsoft accounts only (single sign-on). No separate passwords, so anyone who leaves STL loses access when their Microsoft account is closed.

## Data protection
Based on STL's Data Protection Policy, HR Data Retention Policy and HR Privacy Notice.

**Retention and deletion**
- Unsuccessful candidates (rejected at any stage or withdrawn): delete all their data 6 months after the date of rejection or withdrawal. Offered a job but declined: 6 months after the date the offer was made. This covers form answers, CV, written answers, EO data, scores, comments, emails and audit entries that identify them.
- Deletion runs automatically. It anonymises or overwrites the data so it can no longer be linked to the person, in line with the policy's deletion method.
- **Legal hold:** Kat can mark a candidate as subject to a claim or dispute. This pauses deletion until she removes the hold.
- Anonymised totals (pipeline counts, EO breakdowns) can be kept after deletion, since the policy allows anonymised data to be retained.
- Successful candidates: Kat exports their record and moves it to SafeHR by hand, then confirms the move in the tool, which deletes it from the tool.
- Backups of the tool's data must be deleted after 8 months at most, matching the policy's backup rule.

**Candidate privacy notice and EO data**
- The application form must show a candidate privacy notice before submission (draft with Kat for review).
- EO questions are special category data, so they need explicit, separate consent: optional answers with "prefer not to say", and a clear statement that they're used only for monitoring and never seen by screeners, interviewers or hiring managers. Store EO answers separately from the application.

**Automated decisions**
- Automatic pre-screen rejections count as automated decision-making. The tool avoids purely automated rejections by having Kat confirm each day's auto-rejections before any email is sent. The privacy notice explains that the checks are automated and that candidates can ask for a person to review a decision.

**Access and security**
- Pseudonymisation through anonymised candidate IDs before Round 1, with identity data stored separately, as the policy recommends.
- All data hosted in the UK only (not the EU). Nothing is transferred outside the UK.
- **Audit log** (Kat only, in HR information): who viewed, scored, reassigned, released scores, changed a status or setting, revealed identity or exported data, and when.

**Candidate rights**
- **Candidate export:** Kat can export everything held on one candidate (application, form answers, documents, scores, all scorers' comments with their names, emails, status history) for subject access requests. Kat reviews the export before sending it.
- Kat can correct or delete one candidate's data on request, with the action logged.
- **Re-applicants** are treated as new applications; no linking to past applications.

## Still to confirm (outside the build)
- Final candidate privacy notice text (Kat reviewing the draft).
- Final list of EO questions.
- SPF/DKIM set-up for careers@ in Microsoft 365.

## Not in this version
- Offer stage detail (tracking offers, acceptance, hand-off to the onboarding hub). Keep the Offer tab as a simple list for now.

## Acceptance checks
Test by logging in as each of these and confirming the layout is identical apart from the permission differences above:
1. Kat.
2. A consultant who is a hiring manager on one job.
3. A consultant who is a screener on a job.
4. A consultant who is a Round 1 interviewer.
5. A consultant with no assignments.

For each, check: which top tabs appear (and what HR information shows), what's visible in All and Pre-screening, whether names or IDs show at each stage, who can open and score which candidates, and when scores, comments and rankings appear.
