# Progress

Status only. Goals: `docs/PROJECT.md`. Update this file at the end of every feature (done list, branch row, gaps, changelog).

Last updated: 2026-12-10.

## Verification state (be honest)

- Core tests, web typecheck and lint: pass on every branch.
- Web PDF render tests (`pdf-marksheet`, `pdf-exam-docs`): pass locally.
- **DB service tests have never run in the sandbox** (no MongoDB binary). They run only in CI. Treat `timetable`, `syllabus`, `marksheet-export`, `exam-documents`, `hifz`, `admissions`, `guardian-hifz` as unverified until CI is green.
- `next build` never run in the sandbox (Google Fonts blocked); PDF font tracing on Vercel is unverified.
- Real sms.net.bd adapter has only run against mocks.

## Done

| Area | State |
|---|---|
| Foundation | Monorepo, CI, Clerk auth + webhook, tenancy plugin, first-owner bootstrap, invites, welcome/staff profile |
| Setup | Policy + grading engine, settings page, structure (year/class/section), teaching assignments, setup checklist |
| Students | Students/guardians/enrollment, CSV import, edit/withdraw/reactivate, teacher scoping |
| Attendance | Roster UI, corrections with reason + audit, dashboard "not taken today" |
| Fees | Plans, invoices, payments, receipts, waivers, reversal/void, statements, arrears CSV |
| Exams | Subjects, setup, marks entry, approval, publish, corrections, report card |
| PDFs | Marksheet, admit cards, exam routine (pdfkit, en/bn) |
| Messaging | Channel config + crypto, sms.net.bd + fake adapters, absence alerts, notices, due-date fee reminders, delivery log, cron routes |
| Guardian portal | Link/invite, own SMS consent, children view, results, timetable, hifz |
| Timetable | Minimal grid, teacher/section uniqueness; routine PDFs in the school's own layouts: student class routine, teachers all-together, department master (`/admin/academics/schedule/{class-pdf,teacher-pdf,department-pdf}`); joint classes; periods + times setting; class departments |
| Syllabus | Planner (`planSyllabus`), books, custom chapter marks, non-teaching weeks |
| Branding | School logo upload (PNG/JPEG), default placement, per-print override (top / watermark / both / none) on all PDFs built so far |
| Question papers | Composer (no AI): bn/en/ar, written (2-column landscape) and oral (4-up) layouts, MCQ/fill/true-false/short/long/creative/oral, "answer any N", marks checked in code, DRAFT→REVIEW→APPROVED, PDF with logo, quick-entry editor (`/admin/papers`) |
| Question bank | Questions banked from APPROVED papers (idempotent by hash), browse/search per class+subject, insert into a draft section, remove (approvers) |
| Paper templates | School structure (language, layout, time, marks, sections) saved from any paper by leadership/coordinator; new papers start from it, teachers fill questions |
| Exports | Arrears CSV, student list CSV (`/admin/students/export`, leadership/coordinator, audited), attendance CSV (`/admin/reports/attendance`, per-student counts, teachers own sections, audited), fee collection CSV (`/admin/finance/fees/collection`, payments and reversals by date with net per method, `fees:read`, audited) |
| Private files | `StoredFile` + S3-compatible storage (SigV4 presign, no SDK): upload (PDF/PNG/JPEG ≤5 MB, bytes sniffed), 60 s signed download, delete; leadership/coordinator; audited. No UI yet (first consumer: public admission form) |
| Public admission form | `/apply/<slug>`: off by default (Settings switch + daily cap), consent box, honeypot, signed 3 s–2 h token, per-IP and per-school rate limits, uniform responses, lands as APPLIED (`source: PUBLIC`) |
| Hifz | Sabaq/Sabqi/Manzil tracker, staff and guardian views |
| Admissions-lite | Staff-entered applications, status flow, convert to student |
| Docs | MAP, PROJECT, PROGRESS, DOMAIN-RULES, slim CLAUDE.md (branch `docs/project-map`) |

## Branch stack (merge in this order; retarget each PR base before deleting its base branch)

| # | Branch | Tip |
|---|---|---|
| 1 | chore/next-16-upgrade | bd64199 |
| 2 | feat/notices | b2c5c2d |
| 3 | feat/fee-reminders | b112039 |
| 4 | feat/fee-statements | 6408369 |
| 5 | chore/hardening-2 | 71df4f9 |
| 6 | feat/timetable | 0c82057 |
| 7 | feat/syllabus | b23d107 |
| 8 | fix/syllabus-review | 345f225 |
| 9 | feat/pdf-marksheet | b3d3205 |
| 10 | feat/pdf-admit-routine | 8820be3 |
| 11 | feat/hifz | c03e0c3 |
| 12 | feat/admissions | b5449c4 |
| 13 | feat/guardian-hifz | 6e4cfc6 |
| 14 | docs/project-map | b5be080 |
| 15 | fix/review-small | 4e713e2 |
| 16 | feat/routine-pdf | 0e7213d |
| 17 | feat/routine-sheets | f990f9a |
| 18 | feat/logo | 2f6c2bb |
| 19 | feat/papers | 22144ff |
| 20 | feat/question-bank | 27fcabd |
| 21 | feat/paper-templates | 0d545ef |
| 22 | feat/export-students | 140ad23 |
| 23 | feat/export-attendance | 75be583 |
| 24 | feat/export-fees | 1bb7832 |
| 25 | chore/legacy-css | b580605 |
| 26 | feat/private-files | 3bfc60e |
| 27 | feat/public-admission | merged (#62, #64) |

All stack branches are merged into `main`. Delete the merged remote branches on GitHub and require CI on `main` (owner task). Check `git log origin/main` before branching.

## Known gaps
- Verification levels: CI (real Mongo, mocked S3 and SMS) is the highest level reached so far. Nothing has been verified against real S3, real SMS, an Atlas replica set, a backup restore or a deployed preview. Treat "done" in this file as "merged and CI green" until the pilot gate.
- Fee reminders resume from the start on an incomplete run (idempotent, so safe, but the tail of a very large school can wait); the school rotation follows the clock, not saved progress.
- Not done from review round 2: UNKNOWN SMS state (needs a provider id or idempotency key), file lifecycle states and orphan sweep, malware scan, per-school quota, trusted-proxy config and Turnstile, a shared tenant-safe `bulkWrite` helper, document-level access, cashbook, queue dashboard.
- SMS delivery is at-least-once: a worker that dies after the provider accepted but before `SENT` is written can send twice after the 5-minute stale recovery (the provider gives no id to reconcile). Upload size is also capped by the host's body limit; set one at the proxy.

- Public form: no documents or photos (unauthenticated upload deferred; private files exist but need their own abuse limits), no CAPTCHA (honeypot, token and rate limits only; add Turnstile if abused), no applicant confirmation SMS, no staff alert for new public applications, IP comes from `x-forwarded-for` (trusted only behind Vercel or your proxy). `public-admission.test.ts` is CI only; the upsert-with-filter write has not run against a real Mongo yet. Do not enable for a real school before the PDPA review.
- Private files: nothing uses it yet; `files.test.ts` is CI only (mocks fetch), the SigV4 signer is tested against the AWS documentation vector, never against a real bucket (needs your bucket and `STORAGE_*` env, then upload/download once). No virus scan, no orphan sweep for objects whose row was deleted, no per-purpose reader roles (guardians cannot see files), no quota per school.
- Collection report: `fee-report.test.ts` is CI only; by payment date, not by invoice period; no per-class or per-collector grouping; no PDF/printable daily cash book.
- Attendance report: `attendance-report.test.ts` is CI only; raw counts, no percentages (what counts as attended is school policy); one range of at most 92 days; uses each student's current section, not past enrollments.
- Student export: `student-export.test.ts` is CI only; capped at 5000 rows (flagged `truncated` in the audit, not in the file); the search box is not applied.
- Admissions convert is one transaction (student, guardian, enrollment, application status, audit). Needs a replica set to roll back; the standalone dev fallback can still leave an orphan.
- Production refuses to run without Mongo transactions (`withOptionalTransaction` throws; `/api/health` returns 503), with no override.
- Manzil plan ignores weekly holidays; hifz has no lines-within-a-page tracking.
- Exam documents have no start time; Bangla wording needs school review; digits print 0-9; Arabic falls back to English labels.
- No timetable-vs-syllabus warning.
- PDF fonts are read from `node_modules` at runtime; in a pnpm monorepo the traced path may be wrong on Vercel (`next build` can pass while `/marksheet` fails). Hit all three PDF routes on a preview deploy; if fonts are missing set `outputFileTracingRoot` to the repo root.
- Josefin Sans prints old-style (lowered) digits; check readability of marks and dates in the browser/print pass, swap the Latin font if a school dislikes it.
- Routine PDFs and joint-class service tests (`timetable.test.ts`) run in CI only. Existing timetable slots lack `joint`: re-save them or backfill before the teacher index protects them. Joint clash check is not atomic.
- Routines print no "Prepared by"; period times are one list for all classes.
- Logo lives in MongoDB (400 KB cap), not file storage; move behind `server/logo.ts` when private storage exists. Logo is not yet on in-app notices or the guardian portal header (no notice/pad/question/sheet generators exist yet; they must follow the CLAUDE.md branding rule). The settings `/api/logo` route redirects instead of 401 when the user has no active school.
- Logo tests: render tests run locally; `logo.test.ts` (service, isolation, audit) needs MongoDB, CI only.
- Arabic-Indic digits inside Arabic PDF runs render in reversed order (bidi of whole run); no Arabic digits are printed today (digits are 0-9).
- Legacy CSS removed; preflight ON (`chore/legacy-css`). NOT checked in a real browser: spacing changed where bare `p`/headings/lists relied on browser default margins (now 0). Do the 360px, dark and print pass on `/admin/*`, `/guardian`, `/join`, report card and receipt first.

- Papers: `papers.test.ts` (service, isolation, transitions, race) runs in CI only; render tests run locally. Layout checked by eye against six sample papers only for bn written; en/ar/oral not compared visually. Templates are made by saving an existing paper's structure (no from-scratch template editor); a template cannot be edited, only replaced (archive + save again); templates are not tied to a class. Bank: `question-bank.test.ts` is CI only; no tags/difficulty/chapter link; marks are not banked; no usage count. Answer key (`correctIndex`) is stored but there is no answer-sheet PDF. Paper is not linked to an exam (`examId` unused). Digits in the exam name/subject print as typed.

## Pilot gate (user-owned, blocks real child data)

Full list with owners and evidence: `docs/RELEASE-CHECKLIST.md`.

- [ ] Browser pass: 360px, dark mode, print
- [ ] Real sms.net.bd send/status/balance test
- [ ] Backup restore test
- [ ] PDPA legal review
- [ ] `BOOTSTRAP_EMAIL` set in production
- [x] CI green on the merged stack (re-check after each merge)

## Next

1. Preview-deploy check of the PDF routes (user).
2. ~~Teacher and class routine PDFs~~ (done, on `feat/routine-pdf`).
3. ~~Paper composer~~ (done, `feat/papers`). Question bank done (`feat/question-bank`). Paper templates done (`feat/paper-templates`).
4. Pilot gate in parallel (user).
5. AI skeleton after the gate: `AiJob`, `AiDraft`, `AiUsage`, fake provider, budget gateway, then syllabus wording and question drafts.
6. Later: private storage, then public admission form and OCR import. All planned exports done.

## Changelog

- 2026-12-10: added `docs/RELEASE-CHECKLIST.md` (Pilot Release 0.1, verification levels L1-L4).
- 2026-12-10: fee-reminder tests match the `{ queued, complete }` result and cover the deadline case; PROJECT.md next steps now point at Pilot Release 0.1.
- 2026-12-10: review round 3: approved papers store a content hash and refuse to print if it no longer matches; tenant aggregates reject `$merge`/`$out`; fee reminders honour the cron deadline and report `incomplete` instead of a silent page cap.
- 2026-12-10: review round 2: fee reminders page through every due invoice (no 2000 cap), cron workers rotate the starting school, tenant aggregates reject operator scopes and cross-collection stages, upload audit written only after the object is stored.
- 2026-12-10: paper approval four-eyes rule (OWNER/ADMIN may self-approve, audited), long-question render test, docs row fixes.
- 2026-12-09: public admission form.
- 2026-12-09: first CI run of the DB tests: fixed `getLogo` returning empty bytes (lean() gives a BSON Binary; the logo never printed from the DB path) and 8 test-fixture bugs (see commit).
- 2026-12-09: audit fixes: atomic admission convert, production requires Mongo transactions (+ health check), docs scope sync.
- 2026-12-09: PDF text fitting: ellipsis cuts by grapheme (no split Bangla conjuncts), over-long words wrap instead of truncating, paper header lines shrink to fit. Items 1–8 of the paper review still need the original list.
- 2026-12-08: private file storage service and routes.
- 2026-12-08: removed `globals.css`/`admin.css`, preflight on, 63 bare headings given classes.
- 2026-12-08: fee collection report CSV.
- 2026-12-08: attendance report CSV; `InstitutionLogo` index fix also carried here (same as `fix/lockfile-and-logo-index`).
- 2026-12-07: student list CSV export.
- 2026-12-07: paper templates (save structure from a paper, create from template).
- 2026-12-07: question bank (bank from approved papers, insert into drafts).
- 2026-12-07: question paper composer, PDF (bn/en/ar, written + oral), approval flow.
- 2026-12-06: school logo storage + placement on every PDF; rule added to CLAUDE.md.
- 2026-12-06: routine PDFs redone from the school's samples (student / teachers / department master), joint classes, period times, class departments, punctuation font fix.
- 2026-12-05: first class and teacher routine PDFs.
- 2026-12-05: fonts switched to Josefin Sans / Hind Siliguri / Noto Kufi Arabic (UI + PDFs).
- 2026-12-05: review fixes (admissions form labels/border colour, hifz roster cell, policy doc comment).
- 2026-12: timetable, syllabus planner, PDFs (marksheet/admit/routine), hifz, admissions-lite, guardian hifz, docs set.
- Earlier: foundation through exams, fees, messaging, guardian portal (see git log).
