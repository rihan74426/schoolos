# QA script: role by role, on the synthetic school

Purpose: replace "the code looks right" with "a person did it on a phone". Use the demo school only (`docs/PROGRESS.md`, seed script `packages/db/scripts/seed-demo.mjs`). **Never real children.** Tick each line, write what you saw, and log every miss using the format at the bottom.

## 0. Setup (once)

1. On a dev or preview database: `MONGODB_URI=... node packages/db/scripts/seed-demo.mjs --yes --reset --owner=<your Clerk test user id>`.
2. Sign in as that owner, then invite test accounts from Settings > Team: principal, academic coordinator, teacher, accounts, and a guardian (link the guardian to one seeded student). One real email/phone per test account; use plus-addresses.
3. Give the teacher a teaching assignment for two sections (Settings > Classes and subjects). Set the school SMS channel to the FAKE adapter on preview (never on production).
4. Devices: one ordinary Android phone (360 px wide, Chrome) and one laptop. Note the phone model and Android version in your log.

## 1. Role journeys

Expected for every step: it works, says what happened, and a refused action explains why in the page language.

### Owner / Admin
- [ ] Dashboard: "Do next" shows real pending work first; tiles show oldest waiting age.
- [ ] Settings hub: open each category (classes, branding, rules, team); each loads fast and shows only its own sections.
- [ ] Upload a logo, choose placement, print a marksheet: logo appears as chosen.
- [ ] Students: search, filter by section, open one profile. Jump links work; Edit card is collapsed; withdraw needs a deliberate open and tap.
- [ ] Guardians: turn SMS consent on (with source), off again; set one guardian's SMS language. Confirm the audit log shows both.
- [ ] Admissions: move an application through the pipeline. (Public form stays OFF.)
- [ ] Holidays: add one; attendance for that day shows the closed-day hint.
- [ ] Role preview (Help or /admin/preview): look as teacher, accounts, guardian; compare with the real thing in sections 2 and 3.

### Teacher
- [ ] Sees only the two assigned sections everywhere (attendance, students, marks, papers).
- [ ] Attendance: open a section, "Mark all present", flip three students, save. Reload: values persist. Double-tap Save: one record.
- [ ] Correct yesterday's register with a reason (10+ chars). Without a reason: refused.
- [ ] Offline: open the attendance page, switch to airplane mode, save; reconnect; it submits once.
- [ ] Marks entry for one assessment; submit for approval; edit after submit is refused.
- [ ] Question Studio on the phone: create a paper with one of each section type (MCQ, short, long, fill-in, true/false, creative), preview, save, send for approval. No zooming needed, no lost text when the keyboard opens or the screen rotates.
- [ ] Tasks: accept and complete an offered task; an invigilation notice arrives in the inbox.
- [ ] Try another teacher's section by editing the URL id: not found.

### Principal / Coordinator
- [ ] Approvals: approve one sheet, send one back with a reason; the teacher sees the reason.
- [ ] Publish results; open a report card and the marksheet PDF.
- [ ] Exam seating and admit cards print; `/admin/exams/verify` accepts a printed serial and refuses junk.
- [ ] Coordinator tries a principal-only action: refused.

### Accounts
- [ ] Create fee plan, generate invoices for a section, take a cash payment, print the receipt.
- [ ] Take a payment by another method; reverse one with a reason.
- [ ] Cash book: groups by method and by receiver; close the day; a new payment dated that day is refused; accounts cannot reopen it; a principal can, with a reason.
- [ ] Arrears CSV downloads; the effective due date column respects holidays.
- [ ] Fee reminder run sends one SMS per consenting guardian, none to others.

### Guardian
- [ ] Sign-in lands on the guardian page; only the linked child is visible.
- [ ] Attendance, result and timetable show; fees show if enabled.
- [ ] Toggle SMS consent; receive (FAKE adapter log) an absence alert in the chosen language.
- [ ] Change a student id in the URL: not found. Open an admin URL: refused.

## 2. Cross-cutting passes (each on the phone at 360 px)

| Pass | Screens | Pass condition |
|---|---|---|
| Layout at 360 px | Dashboard, attendance, student profile, marks, Question Studio, notice composer, fee payment, seating | No horizontal scroll, tap targets 44 px, no clipped buttons, keyboard does not hide the field being typed in |
| Dark mode | same list | Readable text and borders, no white boxes |
| Arabic RTL | same list + a PDF | Layout mirrors, numbers and punctuation sit correctly, no overlapping text |
| Bangla | same list | Conjuncts render (no broken letters), wording is natural; flag money, consent, attendance and result wording for native review |
| Print / PDF | Receipt, marksheet, admit card, notice, question paper, routine | Logo as chosen, Bangla and Arabic fonts present, page breaks sensible, A4 |
| Refusals in every language | Try a denied action in English, Bangla, Arabic | The message is in the page language and says what to do |
| Slow network | Throttle to "Slow 3G" on attendance and marks | Clear saving state, no double submit, clear error on failure |

## 3. Security spot checks (from a second account of a different school if you have one)

- [ ] Another school's student, invoice, paper, file or receipt by id: not found.
- [ ] Guardian cannot reach `/admin/*`; teacher cannot reach finance or settings.
- [ ] Public pages (`/`, `/pilot`, `/privacy`, `/terms`, `/data-protection`, `/roles`) load signed out; nothing else does.
- [ ] Sign-in page says SchoolOS and shows no development badge.

## 4. Logging a miss

One line per problem, in this shape, in a shared sheet:

`[severity] role · screen/url · device (phone model, Android, browser) · what I did · what happened · what I expected · screenshot`

Severity: **Blocker** (loses or leaks data, wrong money, cannot finish a core step), **Major** (core step works but is confusing or error-prone), **Minor** (wording, spacing, polish).

## 5. Exit rule

No Blocker open; every Major has an owner; each role journey and each cross-cutting pass was completed once on the phone. Then run the pilot workflow in `docs/RELEASE-CHECKLIST.md` section C.
