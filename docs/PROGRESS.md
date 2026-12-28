# Progress

Status only. Goals: `docs/PROJECT.md`. Release gate: `docs/RELEASE-CHECKLIST.md`. Update this file at the end of every feature (done, gaps, changelog).

Last updated: 2026-12-24 (performance branch; not yet verified).

## Verification state (be honest)

- Highest level reached: **CI** (real MongoDB, mocked S3 and SMS). Core, web typecheck, lint, web DB tests and `next build` run in CI. "Done" below means merged and CI green.
- **Never verified against real services**: sms.net.bd, an S3 bucket, an Atlas replica set (production refuses standalone Mongo), a backup restore, a deployed preview, the PWA install on a real phone, the UI in a real browser at 360px, dark and print.
- The Claude sandbox cannot run DB tests or `next build` (no MongoDB binary, no Google Fonts), so a change to DB code is confirmed only by CI.

## Done

| Area | State |
|---|---|
| Foundation | Monorepo, CI, Clerk v7 (Core 3) auth + webhook, tenancy plugin (queries and aggregates), first-owner bootstrap, invites, welcome/staff profile |
| Setup | Policy + grading engine, settings page, structure (year/class/section), teaching assignments, setup checklist |
| Students | Students/guardians/enrollment, CSV import, edit/withdraw/reactivate, teacher scoping |
| Attendance | Roster UI, corrections with reason + audit, dashboard "not taken today" |
| Fees | Plans, invoices, payments, receipts, waivers, reversal/void, statements, arrears CSV |
| Exams | Subjects, setup, marks entry, approval, publish, corrections, report card |
| PDFs | Marksheet, admit cards, exam routines, class/teacher/department routines (pdfkit, en/bn/ar), grapheme-safe text fitting |
| Branding | School logo (PNG/JPEG), placement default + per-print override on every PDF; logo also in the admin sidebar, mobile header and guardian header |
| Messaging | Channel config + crypto, sms.net.bd + fake adapters, absence alerts, due-date fee reminders (paged), delivery log, cron routes (school rotation, deadline), lock-token job claims |
| Notices | Audience (everyone/class/section), starter templates en/bn, separate SMS wording with insert buttons, live SMS preview and segment counter, 4-segment cap for custom wording |
| Guardian portal | Link/invite, own SMS consent, children view, results, timetable, hifz |
| Timetable and syllabus | Grid, uniqueness, joint classes, periods, departments, syllabus planner, books, chapter marks |
| Hifz | Sabaq/Sabqi/Manzil tracker, staff and guardian views |
| Admissions | Staff-entered applications, status flow, atomic convert to student (one transaction) |
| Public admission form | `/apply/<slug>`: off by default, consent, honeypot, signed token, per-IP and per-school limits, uniform responses |
| Question papers | Composer (AI remake and rich text are separate rows below), bn/en/ar, written and oral layouts, DRAFT→REVIEW→APPROVED, four-eyes approval (OWNER/ADMIN self-approval audited), content hash checked at print, question bank, templates |
| Exports | Arrears, student list, attendance, fee collection CSV (audited) |
| Private files | `StoredFile` + S3-compatible storage (SigV4, no SDK), signed download, audited. No UI yet |
| PWA | Manifest, generic icons, install button, service worker (hashed assets + offline page only, no school data cached) |
| Landing page | `/` in English and Bangla, vision and roadmap labelled not-available (`docs/GO-TO-MARKET.md`) |
| Production safety | Production refuses to run without Mongo transactions; `/api/health` returns 503 then |
| Docs | MAP, PROJECT, PROGRESS, DOMAIN-RULES, RELEASE-CHECKLIST, GO-TO-MARKET, slim CLAUDE.md |

| Navigation and Home | Six areas (Home, People, Academic, Finance, Communication, Institution), mobile tab per area, Home with needs-attention, do-next and collapsed setup checklist |
| Settings and setup journey | Settings hub with category pages; `/admin/setup` seven-step journey with required vs optional steps |
| AI syllabus drafts (skeleton) | Fake provider only. Chapter names and periods; `AiDraft` DRAFT→APPROVED/REJECTED, human edits then saves via `saveSyllabus`; `AiUsage` monthly request guard (`AI_MONTHLY_REQUEST_LIMIT`, default 50); `ai:use`/`ai:approve`; FAKE refused in production. Unverified: DB tests run in CI only. |
| AI providers with fallback | OpenRouter first, then Gemini or any OpenAI-compatible host, in the order of `AI_PROVIDERS`; next provider on any failure. Free tiers are not zero retention, so exam-question remake needs a provider the owner has marked zero retention. Never run against a real provider: tests use a mocked `fetch`; model names and the zero-retention terms must be checked by the owner |
| Product tour | Per-user first-login tour (`UserTour`, versioned), replayable from Help |
| Tour in Bangla and Arabic | Tour panel, stop text and role notes in en, bn, ar (keys `tour*` in `packages/i18n`); a missing key falls back to English. Bangla and Arabic wording written by Claude, not yet read by a native speaker |
| Brand mark | SchoolOS mark for product surfaces only (icons, sign-in, landing, social card); school documents use only the school logo |
| AI question remake | Suggest-only rewrite/variants of one paper item (`ai:remake`), zero-retention provider required, shares the monthly AI guard, fake provider only |
| Rich text in papers | `**bold**` and `++underline++` in question text and MCQ options, toolbar + Ctrl+B/U in the paper editor, real bold/underline in the PDF (bn/en/ar) |
| Admit cards from a list | `/admin/exams/<id>/admit-list`: upload an .xlsx/.csv of names (headings English or Bangla; only Name required; Class, Roll, Section, Exam date optional), check the parsed rows, download cards in the madrasa's printed style (blue header, logo ring, address/phone/term lines typed at print time and remembered in the browser, side tab, dotted fields, signature lines), two per A4. List is never stored. Not yet: school-set colours/address in policy, QR or serial, room/seat on the card |
| Exam seating plan | `/admin/exams/<id>/seating`: choose rooms with a row/column layout, auto-seat active students row by row (optionally mixing sections), move one candidate to a free seat, clear, print room-wise lists. Refused when a room is already used by another exam at an overlapping timed paper. Published exams are locked. Also: visual seat grid, candidate accommodations (front row, extra time, scribe, near door; front row seats first), invigilator duties, boys-only/girls-only/open rooms per plan with optional `Student.gender` (PR #152), and a new-room form on the page. Not yet: accommodations on admit cards, drag-and-drop moves, gender in CSV import/admission |
| Exam invigilators | On the seating page: assign staff to a seated room for one of the exam's timed paper slots; one person cannot hold overlapping duties anywhere in the school (any exam); duplicates refused; remove with audit; printable. Not yet: auto-assign, availability, notifying staff |
| Admit card and routine details | Exam admit cards now show room and seat (from the seating plan), each paper's start-end time, a serial (`AC-` + 10 hex, stable per student and exam) and a "Reissue n" mark on reprints (`AdmitCardIssue`: one row per student per exam, count raised on every print). The exam routine PDF has a Time column. Not yet: a page to verify a serial, QR code, special-needs accommodations |
| Weekly and monthly goals | `/admin/goals` + dashboard tile. Each staff member keeps their own goals for the week (Saturday to Friday) and the month, with an optional planned day; "Planned for today" list; Saturday asks everyone to set the week's goals (gentle reminder Sunday to Thursday until some exist); "what you finished this week last year" appears once there is history. Owner, admin and principal set goals for people below their rank: everyone of a role, or one person at a time; they see each person's progress. Only the owner ticks a goal. Not yet: push/SMS/email reminders (needs a scheduler), carrying open goals to next week, targets with numbers, completion review notes by the assigner |
| Year-end promotion (part 1) | `/admin/promotion`: pick the old and new year, review each section: students with the pass/fail of the class's latest published exam as a suggestion, choose Promote / Retain / Graduate (last class only) / Withdraw and the target sections, apply. Closes the old enrollment, opens the new one, updates the student, audits ids and counts. Needs a decision for every active student. Not yet: transfer out with a certificate, promotion rules in policy (minimum attendance, fee clearance), bulk apply for all sections, undo, copying structure (sections, subjects, teachers) into the new year |
| Yearly goals and monthly plans | `/admin/plans`. Owner, admin and principal set long-term goals for the academic year, write one plan for each month (a banner lists months still without one), link a plan to a yearly goal, and push it to the front board. Vice principals (and leadership) open board plans and hand goals to teachers, coordinators and accounts staff: everyone of a role or one person. Progress = goals done over goals handed out, per plan and rolled up per yearly goal, with what remains. Dashboard tile shows plans on the board. Drafts and yearly goals are hidden from vice principals. Not yet: department and campus goals, expansion plan, student counts per department, plan templates, reminders |
| Departments | `/admin/departments`: a department is the group set on each class. Per year it shows active students per class and department (classes without a department listed apart so totals add up), and each department's academic goals as a number to reach with percent done and what is left. Owner, admin, principal add goals (only for a department that has a class); leadership and coordinators update progress with an optional note (versioned, last 50 updates kept, audited before/after). Department progress = average of its goals. Not yet: department heads, links from a department goal to plans, per-campus split, history chart |
| Campuses and expansion | `/admin/campuses`: add campuses (unique name, optional address), put each section of the current year on one campus (or none), and see sections and active students per campus; sections with no campus are listed apart so totals add up. Expansion plan: steps (new campus, department, classes, other) with optional campus and due day, status planned / in progress / done (versioned, audited before/after); progress = done of total, left, late. Leadership read; owner, admin, principal write. Not yet: campus-wise staff, per-campus fees or attendance, archiving a campus, linking steps to yearly goals |
| Public roles page | `/roles` (public, linked from the landing header): the posts, what each can do and its limits, and a role-by-action grid, all generated from `permissionMatrix` plus plain-language labels in `roles/access.js`. A core test fails if any permission key has no label or a label points at a removed key, so the page cannot go stale. English only for now. Not yet: Bangla text, per-role screenshots |
| Year rollover | Step 1 on `/admin/promotion`: preview, then copy the old year's active sections (same class, name, campus, home room) and, optionally, active teacher assignments (active staff only) into the new year. Upsert on natural keys, so running twice changes nothing; existing sections and assignments are untouched; one audit event with counts. Subjects belong to each class so need no copy. Students move only by the reviewed promotion step. Optional: copy the weekly timetable (periods of copied sections; a teacher is kept only if assigned to that section and subject in the new year and not already busy then, joint classes excepted, else the period is copied with no teacher). Not yet: room inspections, exam setup; undo |
| Promotion undo | On `/admin/promotion`: the latest applied promotions (not yet undone) can be put back with a reason of at least 10 characters. Removes the new-year enrollments, reopens the old ones, restores student section or status. Checked first, so a refusal changes nothing: refused if a student moved again, or attendance was taken in the new section. Audited as `PROMOTION_UNDONE`, once per promotion. Not checked: fees, marks, notices of the new year. Transfer out is the existing Withdraw decision (no separate transfer status); suggestions are already pre-filled from the published result, so there is no separate bulk button |
| Offline attendance queue | A new register submitted with no connection is kept in this browser (ids and statuses only), sent when online, for the same person only; refused items stay visible with the reason. Corrections are never queued. The page itself must already be open: nothing is cached for offline opening |
| Setup blockers | Each setup step lists `requires`; the setup page shows "Do first: …" on a step whose prerequisites are not saved yet (counted from saved data). Steps can still be opened. Room and exam readiness come with those modules. Not browser-tested |
| Exam paper times (lifecycle phase 6, part 1) | Each paper has a date plus start and end time (`Assessment.startTime/endTime`), set on the exam page until the exam is published (`exams:write`, audited `ASSESSMENT_SCHEDULED` with before/after). A slot is refused if it overlaps another paper of the same section that day, in any exam of the school (touching ends are fine). Pure rules in core (`exam-schedule.js`, tested). Not yet: times on the routine and admit-card PDFs, exam rooms, seating, invigilators. DB test in CI only |
| Rooms and classroom checklist (lifecycle phase 4, part 1) | `/admin/rooms` (Institution area): room inventory (name, number, building, floor, capacity, rows × columns, facilities, responsible staff), edit with version check and before/after audit, retire/restore, and an append-only 10-item walk-through (READY only if every item is ticked; wording says it is guidance, not a safety certification). Rooms are separate from sections. `rooms:read` (leadership, coordinators, teachers) / `rooms:write` (leadership, coordinators). DB tests in CI only. Linking rooms to sections/timetable and double-booking checks came later (see part 2 and period rooms); the seating plan is its own row. Not browser-tested |
| Rooms part 2: home rooms and room checks | A section gets an optional home room (`Section.homeRoomId`, same-school active room, audited `SECTION_ROOM_SET`). `/admin/rooms` lists current-year sections with student counts and flags: section larger than its room, two sections in one room in the same period (joint classes may share), used room not marked ready, sections without a room. Rules are a pure function (`roomChecks`, tested). A period can override the home room (period rooms, PR #150: clash check on save, capacity warning, printable room week). DB tests CI only |
| Task Center data model and service (UX-7, part 1) | `Task` model, `tasks:manage`/`tasks:work`, `server/tasks.ts`: create, list, staff list, invite/replace, withdraw, atomic accept, decline, release, start/complete/cancel, all audited. No UI or notifications yet. DB tests written (`tests/tasks.test.ts`) but not run here: CI is the verifier |
| Task Center UI (UX-7, part 2) | `/admin/tasks`: leadership creates tasks (short form, details expandable), filters (Today, Upcoming, Overdue, Unassigned, Awaiting, In progress, Completed), invites/withdraws/takes back/cancels, sees the staff list with availability (own status set on the page; workload shown in the picker). Every staff role sees offers to accept or decline and My tasks to start/complete. Home tile "Task offers". Translated en/bn/ar. Not browser-tested; no notification beyond the tile |
| Task follow-up tiles | Home tile "Tasks to chase" for leadership (unassigned, invitations unanswered for 2+ days or expired, overdue; links to the matching filter) and "My tasks due" for staff (accepted work due today or late). Counts only, tenant-scoped; DB test added (CI). Still no push/SMS/email notification: staff see offers when they open the app |
| Anchored spotlight tour (UX-6) | The tour dims the page around the stop's target (sidebar group or phone tab), scrolls it into view and shows the explanation next to it, above when there is room, else below or beside, clamped to the screen with an arrow. No visible target on this screen: centred card. Does not block clicks; Escape pauses. Placement maths is `lib/tour-place.ts` (unit-tested). Not browser-tested: check sidebar and phone tab bar, RTL, 360px |
| Role preview ("View as") | Header control for OWNER/ADMIN/PRINCIPAL opens `/admin/preview?role=X` for a strictly lower, supported role (`ROLE_RANK` in core, separate from the permission matrix; TEACHER/ACCOUNTS are equal rank). The page renders the same home view the role sees (shared `DashboardView`, `buildKpis`) with synthetic numbers in an inert frame, plus the menu and what is hidden. Reads no school records, has no forms, actor stays the real person, entry logged as `ROLE_PREVIEW_VIEWED` (role only). Only the home view and menu are previewed; other pages are not. Not browser-tested |
| Shell audit and header fix | `docs/audits/shell-audit.md` lists findings, the nav permission map and a breakpoint checklist. Translucent surfaces (`bg-surface/85`, `/90`) now emit CSS, so the sticky header and action bars are no longer transparent; sidebar labels no longer use letter-spacing (breaks Bangla/Arabic). Not tested signed in |
| Shell and dashboard in 3 languages, light-mode fix | Shell (workspace label, aria labels, role names, theme button), dashboard (greeting, sections, quick actions, KPI tiles, setup steps) read from `@schoolos/i18n` through `lib/t.ts`; `tests/i18n-parity.test.ts` fails on missing keys, empty values or changed placeholders. `color-scheme` follows the chosen theme; muted text raised to 5.2:1. Dashboard setup and KPI reads now run together. Bangla/Arabic wording needs a native read; settings, setup pages and other admin pages still have English (see audit) |
| Language switch | EN / বাং / عر buttons in the admin header and the guardian header; the choice is a per-browser cookie (`schoolos-locale-pref`, 1 year) that beats the school default; Arabic flips the page to RTL. Not tied to the account, so a new browser starts at the school default |
| Guardian portal in Bangla and Arabic | Guardian home and child pages follow the school default language (`schoolos-locale` cookie, `g*` keys in `packages/i18n`); statuses, ratings, weekdays, fees, results and the SMS toggle message are translated; Arabic arrow flips in RTL. Wording written by Claude, needs a native read; not seen in a browser (needs a signed-in guardian) |
| New applications tile | Home shows APPLIED applications to roles with `admissions:write`, as a needs-attention item when above zero |
| SMS uncertain state | Unknown-outcome sends become `UNCERTAIN`, shown in the delivery log with Send again / Do not send (audited, guarded once); the Home tile counts failed and uncertain |

## Branches

- `perf/dashboard-first-pass` off main `eb8acab`: setup existence checks, request-local logo deduplication, overdue-only dashboard finance read, streamed dashboard content, optional named timings and repaired finance benchmark. Pending CI and deployed preview comparison. See `docs/PERFORMANCE.md`.


Delete merged remote branches on GitHub and require CI on `main` (owner task). Check the remote `main` before branching (`git ls-remote origin main`).
All feature branches through #143 are merged into `main` (#144 open). Always target `main` with a PR; a PR stacked on another branch is lost when its base merges first.

## Known gaps

**Integrity and security**
- SMS with an unknown outcome (worker died mid-send, request timed out or reset, unreadable 200) is `UNCERTAIN`: never retried automatically, so no double SMS. Staff resend or dismiss it in the delivery log; they cannot yet check whether it arrived (sms.net.bd has no lookup without the request id). Not tried against the real provider.
- Fee reminders restart from the first invoice after an incomplete run (safe, idempotent; the tail of a very large school can wait). School rotation follows the clock, not saved progress.
- Admission convert needs a replica set to roll back; standalone dev can still leave an orphan. `tests/transactions.test.ts` runs on a one-node replica set (`MongoMemoryReplSet`, no extra CI job) and proves a failed audit rolls back the conversion and a student status change.
- `bulkWrite` goes through `tenantBulkWrite` (`packages/db/src/tenant-bulk.js`): every filter, inserted document and replacement must carry the one institution and no update may move a row. Unit tests in `packages/db`; `tests/bulk-write-audit.test.ts` fails on any raw `.bulkWrite(` in app code.
- Approved papers made before the content hash existed are not hash-checked.
- `pnpm audit --prod` outside the frozen mobile app: the zod (high) and mongodb driver (moderate) findings are fixed by the zod 4 and mongoose 9 upgrades. Re-run the audit after dependency changes; the mobile app (frozen) still carries its own findings.
- Upload size is also bounded by the host body limit; set one at the proxy. Public form IP comes from `x-forwarded-for` (trust only behind your proxy).

**Files**
- Nothing uses private files yet. `files.test.ts` mocks fetch; the signer is checked against the AWS vector, never a real bucket (needs `STORAGE_*` env, then one upload and download). No virus scan, orphan sweep, per-purpose reader roles, quota, or lifecycle states.

**Public admission form**
- No documents or photos, no CAPTCHA (add Turnstile if abused), no applicant SMS. Staff see new applications as a Home tile ("New applications", APPLIED only, links to the filtered list); there is no SMS or email push to staff. `public-admission.test.ts` is CI only. Do not enable for a real school before the PDPA review.

**Messaging**
- Notices: no scheduling, no saved school templates, no per-guardian fields (child's name), SMS is plain text. Notices page has no rich text yet.

**PWA**
- No offline data: with no connection a signed-in user sees the offline page. Cached pages would keep child data on shared phones; a read-only offline mode needs per-user storage cleared on sign-out. No offline attendance queue (needs conflict rules). Not tried on a real phone or in Lighthouse.

**Reports**
- Fee collection: by payment date, no per-class or per-collector grouping, no printable cash book.
- Attendance report: raw counts (attended is school policy), one range up to 92 days, uses each student's current section.
- Student export: capped at 5000 rows (flagged in the audit, not the file).

**PDFs and layout**
- The Vercel build warned "Dynamic filesystem access causes tracing of the whole project" at the font lookup in `server/pdf/kit.ts`; it now carries `turbopackIgnore` comments (the fonts are already listed in `outputFileTracingIncludes`). Not confirmed: check the next Vercel build log for the warning and hit every PDF route once.
- PDF fonts are read from `node_modules` at runtime; in a pnpm monorepo the traced path may be wrong on Vercel. Hit every PDF route on a preview deploy; if fonts are missing set `outputFileTracingRoot` to the repo root.
- Josefin Sans prints old-style digits; check readability in the print pass. Arabic digits inside Arabic runs would reverse (none printed today). Arabic falls back to English labels in exam documents; Bangla wording needs school review; exam documents have no start time.
- Routines print no "Prepared by"; period times are one list for all classes. Existing timetable slots lack `joint` (re-save or backfill); the joint clash check is not atomic. No timetable-vs-syllabus warning.
- Papers: en/ar/oral layouts not compared by eye (only bn written). Templates cannot be edited, only replaced, and are not tied to a class. No answer-sheet PDF (`correctIndex` is stored), paper not linked to an exam (`examId` unused). Bank has no tags or difficulty.
- Logo lives in MongoDB (400 KB cap); move behind `server/logo.ts` when private storage is in use.

**UI**
- Guardians cannot pick their own language: it is the school default. Server error messages (for example "not found") are still English; notices show in the language the school wrote them.
- Legacy CSS removed, preflight ON, **not checked in a real browser**: spacing changed where bare `p`/headings/lists relied on browser margins. Do the 360px, dark and print pass first.
- Hifz: Manzil plan ignores weekly holidays; no lines-within-a-page tracking.

## Pilot gate (user-owned, blocks real child data)

Full list with owners and evidence: `docs/RELEASE-CHECKLIST.md`.

- [ ] Branch protection with required CI on `main`
- [ ] Browser pass: 360px, dark mode, print
- [ ] Preview deploy on an Atlas replica set (health shows `transactions: true`)
- [ ] Real sms.net.bd send/status/balance test
- [ ] Real S3 upload/download/delete
- [ ] Backup restore test
- [ ] PDPA legal review
- [ ] `BOOTSTRAP_EMAIL` set in production
- [x] CI green on `main` (re-check after each merge)

## Next

1. Requested, in order: pick a real AI provider (user, decide later) and add its adapter in `server/ai/provider.ts`, then the Word-like paper editor with AI re-make of a question, then lifecycle and workflow polish.
2. Pilot gate in parallel (user). Pilot Release 0.1 comes before new modules.
3. After the pilot: queue and health dashboard, file lifecycle, SMS `UNKNOWN`, cashbook, offline reading, OCR, hostel and per-campus staff, fees and attendance.

## Changelog

- Papers: question cards, first step of the Question Studio (review "High": editing too technical). Sections of kind MCQ, SHORT, LONG, FILL and TRUE_FALSE open in a Cards view by default: one card per question, separate option fields, a radio for the correct option, add/remove/duplicate, a warning when no key is marked. A Text/Cards toggle keeps the pipe-separated text for fast entry, bold/underline and the other kinds (creative, oral, box). The section text stays the single source of truth, so save, marks check, bank, AI remake and the data model are unchanged. A typed `|` is stored as a look-alike bar so it cannot split a field. New `components/admin/question-cards.tsx`, keys `qs*`. Not browser-tested: needs a signed-in session at 360px, dark and RTL.
- Papers: editor typing performance (review "High" item). Measured compute per keystroke on a 12-section, 720-question paper: parse all sections 0.35 ms, marks check 0.06 ms, JSON 0.15 ms, so the arithmetic was never the cost. The cost is React re-rendering every section's fields on each keystroke. Sections are now a memoized `SectionCard` with stable callbacks (only the edited section re-renders), parsed items are cached per kind+text, the body JSON is built once, the marks check runs on a deferred value, and `t` is memoized. Real-device effect still unmeasured (needs a browser/Android profile).
- Fix: MCQ quick entry no longer mistakes numeric options for the answer key. The key is now written `#n` (`#0` = no key); a bare trailing digit still works when it is a valid option number. Before, `Q | 1 | 2 | 3 | 4` saved as three options with key 4, and any numeric last option was lost on save and reload. Found in the 27 December review (Critical #1). Still open from that review: saved/unsaved state for PDF preview and review (Critical #2), structured question cards (Question Studio), typing performance, live speed measurements.
