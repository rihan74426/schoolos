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
- Student export: capped at 5000 rows (flagged in the audit, not the file); search box not applied.

**PDFs and layout**
- The Vercel build warned "Dynamic filesystem access causes tracing of the whole project" at the font lookup in `server/pdf/kit.ts`; it now carries `turbopackIgnore` comments (the fonts are already listed in `outputFileTracingIncludes`). Not confirmed: check the next Vercel build log for the warning and hit every PDF route once.
- PDF fonts are read from `node_modules` at runtime; in a pnpm monorepo the traced path may be wrong on Vercel. Hit every PDF route on a preview deploy; if fonts are missing set `outputFileTracingRoot` to the repo root.
- Josefin Sans prints old-style digits; check readability in the print pass. Arabic digits inside Arabic runs would reverse (none printed today). Arabic falls back to English labels in exam documents; Bangla wording needs school review; exam documents have no start time.
- Routines print no "Prepared by"; period times are one list for all classes. Existing timetable slots lack `joint` (re-save or backfill); the joint clash check is not atomic. No timetable-vs-syllabus warning.
- Papers: en/ar/oral layouts not compared by eye (only bn written). Templates cannot be edited, only replaced, and are not tied to a class. No answer-sheet PDF (`correctIndex` is stored), paper not linked to an exam (`examId` unused). Bank has no tags or difficulty.
- Logo lives in MongoDB (400 KB cap); move behind `server/logo.ts` when private storage is in use. Settings `/api/logo` redirects instead of 401 with no active school.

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

- 2026-12-26 feat/paper-layout (question maker part 3): print options per paper, stored as optional `content.page` (core `pagePrefsSchema`, `pagePrefs()` fills defaults, so old papers print exactly as before): paper size A4/A5/B5/Legal, landscape/portrait, 1 or 2 columns, margin 10-40, font 9-14, MCQ options per line (auto/4/2/1), line between columns, Name/Roll/Marks line under the header. New numbering styles PAREN `(a)` and BULLET. Editor has a collapsible Page layout panel (English text, like the rest of the papers editor, still on the English-literals allowlist). Changing options needs re-approval like any edit (content hash). Not done: Bangla digits switch, header templates (simple/compact), drag reorder and symbol toolbar (part 4). Not checked by eye: printed A5/B5/portrait pages. DB tests not run here (no MongoDB binary); CI is the check.
- 2026-12-25 feat/paper-boxes (question maker part 2): new question kind BOX, writing boxes for play and nursery papers. Item fields `cells` ("A,,C,,E": letters, empty entry = empty box) and `boxes` (N empty boxes). Quick entry `instruction | A,,C,,E` or `instruction | 8`. Drawn in the PDF in all three languages, wraps to rows, right to left in Arabic. New `play` pattern (three box sections + handwriting line = 100) and the suggestion picks it for play, nursery, KG and Nazera classes. The AI remake panel is hidden for BOX (nothing to remake). Question bank keeps only the instruction for a banked BOX item (cells and boxes are not banked). Numbering styles and page layout options are next.
- 2026-12-25 fix/pattern-english-names: pattern suggestion now also knows English subject names (Fiqh, Aqaid, Hadith, Tajweed). The CI run of the patterns PR had failed on exactly this (the test expected Fiqh to suggest the Islamic pattern); it was merged before CI finished, so this restores a green main.
- 2026-12-25 feat/account-menu: account menu in the header (name, role, school; shortcuts for what the role may do; profile, inbox, institution setup when allowed; view-as for leadership; sign out). Staff had no sign-out in the admin shell before. New `/admin/profile` for every staff role. Sidebar: "Institution setup" now needs a write-type permission (structure, team, assignments, rules), so teachers no longer see it. `Need` can be a list (any one is enough). Header "view as" form moved into the menu. Stacked on feat/paper-maker.
- 2026-12-25 feat/paper-maker (part 1 of the question-maker merge): eight built-in exam patterns (class bands, maths, Arabic, Islamic studies, English) on the paper create form, plus "suggest from class and subject". Pure code in `packages/core/src/papers/patterns.js`; every pattern totals 100 and is tested. Questions stay empty, so submit stays blocked until written. The school's own template wins over a pattern. Next parts: writing boxes and numbering styles, page layout options, editor extras (drag reorder, symbol toolbar). AI generation from the uploaded tool waits for the pilot gate. DB tests not run here (no MongoDB binary); CI is the check.
- 2026-12-25 i18n/sweep-5: seating plan, exam mark sheet (with correction request) and admit-cards-from-a-list translated. Admit-list client form takes a `labels` prop (`adm` keys). Admit-list page left the Bengali-literal exempt list.
- 2026-12-25 i18n/sweep-4: exam detail page translated; removed its duplicated navigation line (seating and admit-list links now share one line). The stored reason when removing a pass decision stays English on purpose (audit data, not display text). Stacked on i18n/sweep-3.
- 2026-12-25 i18n/sweep-3: exams list, approvals and results translated; `StatusBadge` is now an async server component that shows a translated status (`st_<STATUS>` keys).
- 2026-12-25 i18n/sweep-2: attendance page and register, admin error page, grading and hostel placeholders translated. Client components get their text as a `labels` prop (`lib/client-t.ts`: `pick` on the server, `makeClientT` in the browser). Admin error boundary reads `<html lang>`. Stacked on i18n/english-sweep.
- 2026-12-25 i18n/english-sweep: students list and student profile moved to EN/BN/AR translations. New `tests/english-literals.test.ts` fails on hard-coded English in JSX text and text props; files not yet migrated are in its `NOT_MIGRATED` list (130 at start). Remove a file from the list when it is done. Bangla/Arabic wording needs a native review.
- 2026-12-24 perf/dashboard-overlap: dashboard page starts setup-progress and KPI reads before the staff-profile check, so the check no longer adds a wave. Stacked on perf/fewer-waves.
- 2026-12-24 perf/fewer-waves: fee summary runs the aggregate and the late-fee pass together; seating plan reads seats and candidates together; wave budgets tightened (fee 4, seating 6). Verify the new counts in CI `PERF` lines.
- Perf root cause found with the latency probe: functions ran in Virginia (iad1), Atlas is in Mumbai, 200 ms per database round trip, 1.8 s cold connect. `vercel.json` (repo root and `apps/web`) now pins `regions: ["bom1"]`. Re-run `/api/cron/latency` after deploy; target median under 15 ms. Needs your check that Vercel's Root Directory reads one of the two files.
- Perf review of #175: claims checked against the code (existence checks, per-render logo cache, overdue-only aggregate on the `{institutionId,status,dueDate}` index, Suspense body, opt-in timing without ids). Added `/api/cron/latency` (function region vs database round trip, answers the region question without console access) and an index check for the overdue filter in `perf-baseline.test.ts`; flagged the earlier invalid fee-summary baseline number.
- Sidebar fix: the folded areas never folded (the `grid` class beat the `hidden` attribute). Areas are now a two-level tree: icon row per area with a chevron, pages indented behind a guide line, smooth height animation, folded links inert (out of tab order), single-page areas are plain links, current area opens by itself. Test `nav-group.test.ts`. Mobile bottom bar unchanged. Browser check not done.
- 2026-12-24 (proposed): dashboard performance first pass. No production speedup claimed; preview timings, browser trace and CI are required before merge. The previous fee baseline did not seed an institution policy and therefore timed a no-policy early return.


- Fix: saving an SMS key crashed the Communications page (500) when `MESSAGING_ENCRYPTION_KEY` was missing or malformed on the server, because the action rethrew the error. `saveChannel` now returns a plain error without saving; the Communications and notice actions use `actionFailure` (logs the message, shows a sentence) so an unexpected error never answers 500. Test now says when the saved key cannot be read. New SMS provider BulkSMSBD (sender ID required, key in the POST body, no delivery reports).
- In-app task notes: completing tells the creator; cancelling tells the assignee or open offeree; a daily job (`/api/cron/task-reminders`, workflow `task-reminders-cron.yml`, 02:30 UTC, same `APP_URL`/`CRON_SECRET` secrets) notes assignees once per school day about work due today or overdue (`Task.dueRemindedOn`, claimed with a guarded update before the note is written). In-app only; SMS/email still not built.
- Translation migration done: seating page (new room form, gender rooms, arrangements, notices, grid) and settings prompts use the shared EN/BN/AR text. `bengali-literals.test.ts` is now strict: no page may hold Bengali text (taka sign allowed; language-name pages exempt). Remaining English-only strings on seating/invigilator blocks are older debt. Arabic needs native review.
- Translation migration, part 3: timetable room field, draft-paper delete prompt, room weekly schedule page and the room card link use the shared EN/BN/AR text. Syllabus and admit-list only name the language "বাংলা" so they are exempt. Hard-coded-Bengali list: 8 -> 2 pages (seating, settings).
- Translation migration, part 2: inbox (title, notes, buttons, dates in the reader's locale), in-app note wording and the goals remove prompt use the shared EN/BN/AR text. Communications and notice composer only name the language "বাংলা" so they are exempt. Hard-coded-Bengali list: 12 -> 8 pages. Arabic still needs a native review.
- Translation migration, part 1: student list and profile, invoice, fee statement, hifz entry and report card pages now use the shared EN/BN/AR translations (links, gender field, confirm prompts). Hard-coded-Bengali list is down from 18 to 12 pages (`bengali-literals.test.ts`). Arabic wording is machine-quality, needs a native review.
- Dashboard: while fewer than half the setup steps are done the "Getting started" card comes first (new school sees what to build); after that the daily numbers lead and setup stays below. Test `dashboard-order.test.ts`. The dashboard already had needs-attention, do-next and running-smoothly sections; a separate "today's work" block is not built.
- Browser QA fixes: admissions gender label/options and the inbox bell now come from the shared translations (EN/BN/AR keys `genderOptional`, `genderMale`, `genderFemale`, `inboxTitle`, `inboxUnread`). Sidebar areas fold and unfold (`NavGroupSection`; Home and the area holding the current page start open). New ratchet test `bengali-literals.test.ts` lists the 18 pages that still hold hard-coded Bengali; the list may only shrink. Still open from the audit: dashboard next-step guidance, moving those 18 pages into the translations, 360px/RTL/keyboard checks.
- Links to the student profile from the published results table (name) and the report card page, only when the role has `student:read`. Attendance register not linked (client component, left as is).
- Admit cards print the student's exam arrangements (front row, extra time, scribe, near the door) on a bold line under the room; kinds only, the private note is never printed. EN and BN labels. Bangla wording still needs a school's review.
- Gender in CSV import (`gender` column: MALE/FEMALE or male/female/m/f/ছেলে/মেয়ে; empty = unset; other words are a row error), student export, and staff admission form (`Application.gender`, carried to the student on conversion). Public admission form not changed. Needs CI for the two new DB tests.
- `RELEASE-CHECKLIST.md`: Evidence column for C2-C10 now names the CI tests that cover each step; added measured-at-pilot-size section. Levels unchanged (still L2; L3/L4 need your preview and a real school).
- Contextual links (Bengali): student profile → fee statement and hifz; invoice and fee statement → student profile and statement; hifz → student profile. Each link shows only if the role has the permission (`fees:read`, `hifz:read`, `student:read`). `getInvoiceDetail` student now carries `id`. Not done: links from attendance, results and exams to the student; browser check.
- Confirm before hard-to-undo actions: `ActionForm` takes `confirm` (Bengali prompt, cancel leaves the form alone). Applied to void invoice, reverse payment, delete draft paper, delete hifz entry, remove goal, revoke invite, remove logo, remove accommodation, remove invigilator. `tests/confirm-audit.test.ts` fails if a void/reverse/delete/remove/revoke action form has none. Browser check not done (needs sign-in).
- Baseline numbers (CI, 600 students, median of 5, time / db calls): dashboard 14 ms/16; student list 2/2; search 9/2; attendance register 6/4; missing attendance 4/5; invoice list 17/4; fee summary 1/1 (INVALID: no fee policy was seeded, see PERFORMANCE.md; read the corrected CI numbers); exam candidates 10/2; seating 17/5; results 5/3. All 7 hot filters use an index. Nothing to optimise at pilot size; re-run when data grows 10x.
- Performance baseline test (`tests/perf-baseline.test.ts`): pilot-sized school (24 sections, 600 students, 3,600 invoices, 1,440 attendance days) plus a neighbour school. Times and counts database calls for dashboard, student list/search, attendance, fees, exam candidates, seating, results; checks hot filters use an index. Numbers print in the CI log (`PERF`/`PLAN` lines); limits are loose. No app changes before the numbers are read.
- Lifecycle test, guardian part (`tests/lifecycle-guardian.test.ts`): two admissions converted through the real service link each parent to their own child; attendance, invoices (and a payment) and published results then show only the parent's own child (other child's id gives not-found, teacher notes stay internal, results appear only after publish); after a withdrawal the parent keeps history. The guardian-to-login link is set directly in the test (the invitation join flow is tested elsewhere).
- In-app task notices: `InAppNotice` (one row per recipient, kind only, 90-day expiry), written in the same transaction as invite, withdraw, accept, decline and release; bell with unread count in the header (staff with `tasks:work`) and `/admin/inbox` (mark one or all read). Bengali only. Nobody is notified of their own action. Not done: cancel/complete notices, due-date reminders, push/SMS/email (needs consent rules and a scheduler). DB tests (`tests/inapp.test.ts`) unverified locally, CI verifies.
- Lifecycle test extended (`tests/lifecycle.test.ts`): the same students go on through attendance (only current section members), fees (active students only, once per period, payment settles), year-end promotion (history, invoices and attendance stay; old exam candidates empty) and next-year billing. Results publish is still not in the chain (needs marks sheets and a grading scheme fixture). Admission conversion is covered separately in `tests/admissions.test.ts` and `tests/transactions.test.ts`.
- Transaction rollback proven in CI: `tests/transactions.test.ts` (replica set) breaks the audit write mid-way and checks admission conversion and student withdrawal leave no partial data, then retry succeeds. Other transaction users are not yet covered (payments, results, promotion).
- One exam candidate list: `server/candidates.ts` (`examCandidates`: ACTIVE students in a section with a paper in the exam) now feeds seating, admit cards and accommodations. The seating page drops seats of students who left the exam and warns (Bengali) about candidates without a seat or seats to remove (`seatingGaps`). New `tests/lifecycle.test.ts` runs enrol, exam, seat, admit cards, withdraw, new enrolment, section move and a second school through the real services. DB tests unverified locally, CI verifies. Not covered yet: admission conversion, fees, attendance, results, promotion in the same chain; the Excel admit-card list is still a separate, import-only path.
- Quality baseline (audit follow-up): `tenantBulkWrite` helper used at all six call sites with unit tests and a source scan; status table rows for seating, rooms, task center and role preview reconciled with merged PRs #147-#151. No new feature.
- Seating: boys-only / girls-only / open rooms per plan (`Student.gender`, optional, set on the add and edit student forms; not yet in CSV import), and a "new room" form on the seating page (rows x columns = seats, optional smaller limit). Restricted rooms fill first from their own group; students with no gender go to open rooms; the plan is refused with counts if a group does not fit. Bengali only. DB tests unverified locally. Not done: gender in CSV import and admission, drag-and-drop.
- Exam seating: visual seat grid per room (print-friendly, board at the front) and exam accommodations (`ExamAccommodation`: FRONT_ROW, EXTRA_TIME, SCRIBE, NEAR_DOOR). FRONT_ROW candidates are seated first (row 1 of the first room); a manual move or small room that breaks it is flagged. Audited (`EXAM_ACCOMMODATION_SET/REMOVED`). New text Bengali only. DB tests (`tests/seating.test.ts`) unverified locally, CI verifies. Not done: accommodation on admit cards, extra-time on timetable, drag-and-drop moves.
- Period-specific rooms: `TimetableSlot.roomId` (empty = section's home room), room-clash check on save (own or home room, joint classes may share), capacity warning, partial unique index per room/time, room shown in timetable grids, printable room week at `/admin/rooms/[roomId]/schedule`, rollover keeps active rooms. New text is Bengali only (user decision 2026-12-20). Branch `feat/period-rooms` off main. Status-table Rooms row (in #146): drop the gaps "no period-specific rooms" and "no double-booking detection"; remaining: room change history, unavailable-room dates.
- Navigation audit as tests (`tests/nav-audit.test.ts`, no database needed): every menu item has a page; no role sees a menu item whose page needs a permission that role lacks; every page has a guard; every label exists in en/bn/ar; no duplicate items; all 116 literal `/admin` links in code point at an existing route. Result at the time: all pass, nothing to fix. Branch `feat/nav-audit`.
- Untranslated admin pages (English only, by count of hard-coded text, biggest first): syllabus, schedule, invoice detail, fees, students list and detail, exam detail, admissions, hifz student, goals, exams list, communications, fee plans, seating, promotion, papers, hifz, plans, mark sheets. Translate in batches by daily use: students, attendance, fees, admissions first.
- Staff availability and workload on the Task Center (`StaffAvailability`, `setMyAvailability`, `listStaff` workload). Branch `feat/availability` off main. Status-table row for Task Center (in #146) should drop the gap "availability always not set"; remaining gap: no push, SMS or email notice.
- Role preview shows the real dashboard view with sample data (`lib/kpis.ts` `buildKpis`, `components/admin/dashboard-view.tsx`). Branch `feat/preview-dashboard`. The status-table row for role preview (in #146) should then read: renders the real home view with sample data; gaps: only home and menu previewed.
- `/roles` in Bangla (`roles/access-bn.js`, test that every label has Bangla). Branch `feat/roles-i18n`. Also lands the status-table reconciliation that #145 missed.
- Promotion undo (`server/promotion-undo.ts`, `undoPromotionSchema`). Branch `feat/promotion-undo` off main.
- Year rollover can also copy the weekly timetable (`copyTimetable`). Branch `feat/rollover-timetable` off main.
- Year rollover (copy sections and teacher assignments into the new year; `server/rollover.ts`, core `rollover.js`). Branch `feat/rollover`; includes #140 and #141 (merge them first).
- Public `/roles` page: who can do what, from the real permission matrix. Branch `feat/roles-page`; includes #140 (merge it first).
- Campuses page and expansion plan (`Campus.address`, `ExpansionMilestone`, `server/campuses.ts`, `/admin/campuses`, core `campuses.js`, permissions `campuses:read|set`). Branch `feat/campuses` off main.
- Departments page: students per class and department, department academic goals with progress (`DepartmentGoal`, `server/departments.ts`, `/admin/departments`, core `departments.js`, permissions `departments:read|update|set`). Branch `feat/departments`; includes #138 (merge it first).
- Yearly goals and monthly plans with front board and VP team goals (`YearGoal`, `MonthPlan`, `Goal.planId`, `server/plans.ts`, `/admin/plans`, core `plans.js`, permissions `plans:set` `plans:work`). Branch `feat/plans`.
- Goals: weekly (Saturday start) and monthly goals per person, leader assignment by role or person, Saturday prompt, same-week-last-year recap (`Goal`, `server/goals.ts`, `/admin/goals`, core `goals.js`, permissions `goals:own` `goals:assign`). Branch `feat/goals`.
- Year-end promotion part 1 (`server/promotion.ts`, `/admin/promotion`, core `promotion.js`, permission `promotion:manage`). Branch `feat/promotion`; includes #135 (test-only fix).
- Admit card details: room, seat, times, serial, reissue count; routine PDF times (`AdmitCardIssue`). Branch `feat/admit-card-details`, off main.
- 2026-12-17: setup steps know their prerequisites and the setup page names what to do first.
- Admit cards from an Excel/CSV list (`server/admit-list.ts`, `server/pdf/admit-card-list.ts`, core `admit-list.js`, dependency `read-excel-file`). Branch `feat/admit-card-list`, off main.
- Exam logistics part 3: invigilator duties (`InvigilationDuty`, `server/invigilation.ts`). Branch `feat/exam-invigilators`; includes #128 and #129 (merge them first).
- Exam logistics part 2: seating plans per exam (`ExamSeat`, `server/seating.ts`, `/admin/exams/<id>/seating`). Branch `feat/exam-seating`; includes #128 (merge #128 first).
- 2026-12-17: exam papers get start/end times with same-section overlap check.
- 2026-12-17: rooms part 2: section home rooms, capacity and double-booking checks.
- 2026-12-17: rooms module part 1: inventory, edit, retire, inspection checklist.
- 2026-12-17: setup page and the page-heading eyebrow ("Administration", on every admin page) are translated en/bn/ar. Settings categories and other admin pages still have English.
- 2026-12-17: fixed production build: Task Center server actions are `async function` declarations (Next requires every export of a "use server" file to be an async function).
- 2026-12-17: tour is an anchored spotlight with the explanation beside the highlighted area.
- 2026-12-16: Task Center UI at /admin/tasks, nav entry under Home, dashboard tile; `bg-bg/90` now emits CSS too.
- 2026-12-16: Task Center part 1: model, permissions, service and tests (no UI).
- 2026-12-16: UX-9/10 first slice: shell and dashboard translated (en/bn/ar, 68 keys), parity test, native `color-scheme` per theme, muted text contrast 5.2:1, no uppercase/letter-spacing on dashboard KPI and eyebrow labels.
- 2026-12-16: UX-8 phase 1-2: shell audit doc; fixed transparent sticky header (alpha-capable `surface` colour) and sidebar letter-spacing. Other audit findings stay open in the doc.
- 2026-12-15: browser-tab icon (`app/icon.png`) is transparent; the iPhone home-screen icon and the installed-app icon stay on white on purpose (iOS fills transparency with black).
- 2026-12-15: signed-in visitors on the landing page get "Open dashboard"; sign-in and sign-up send people to /admin/dashboard (fixes the loop back to the landing page).
- 2026-12-15: language switch for staff and guardians.
- 2026-12-15: guardian portal in Bangla and Arabic.
- 2026-12-15: Home tile for new admission applications.
- 2026-12-15: SMS `UNCERTAIN` state instead of automatic resend after an unknown outcome.
- 2026-12-15: silence the Turbopack whole-project tracing warning at the PDF font lookup.
- 2026-12-14: docs sync (this file, PROJECT stack and AI status).
- 2026-12-13: offline attendance queue (#98); rich text in question papers (#97); typecheck fix (#99).
- 2026-12-12: product tour, brand mark, AI question remake (suggest-only), navigation redesign, Home, settings split, setup journey (#80 to #96); CI test-scope fixes.

- 2026-12-11: AI syllabus skeleton (`feat/ai-syllabus`): drafts only, fake provider, human approval, monthly guard.
- 2026-12-11: guardian message editor (templates, SMS wording, preview, counter); PWA and logo in the app; Clerk 7 upgrade; landing page and `GO-TO-MARKET.md`; this file rewritten (stack table dropped, gaps grouped).
- 2026-12-10: review rounds 1 to 3: atomic admission convert, production needs Mongo transactions, SMS lock tokens, queue isolation per school, fee reminder paging and rotation, tenant aggregate guards (`$merge`/`$out`/`$lookup`), upload audit after storage, paper four-eyes approval and content hash, PDF grapheme-safe fitting, `RELEASE-CHECKLIST.md`, CI test fixes.
- 2026-12-09: public admission form; first CI run of the DB tests (fixed empty logo bytes from the DB and 8 fixture bugs).
- 2026-12-08: private file storage; legacy CSS removed, preflight on; fee collection and attendance CSV.
- 2026-12-07: student export, paper templates, question bank, paper composer and PDF.
- 2026-12-06: logo storage and placement on every PDF; routine PDFs in the school's layouts.
- 2026-12-05: fonts switched to Josefin Sans / Hind Siliguri / Noto Kufi Arabic; first routine PDFs; review fixes.
- Earlier: foundation, exams, fees, messaging, guardian portal, timetable, syllabus, hifz, admissions (see git log).
- Offline attendance: cannot open the register with no signal (pages and rosters are deliberately not cached, a shared phone must not keep child names). Queued items stay in localStorage until sent, dismissed or 3 days old, including after sign-out (ids and statuses only). Not tested on a real phone with a flaky network; `OfflineSync` has no automated browser test.


## Lifecycle status (replaces the 2026-12-17 plan, which was stale)

State as of 2026-12-20. "Merged" = on `main`. CI on `main` was red from #137 on (five test-only bugs, fixed in #145); verify the latest `main` run before trusting any row. Nothing below has real-browser or real-service evidence.

| Capability | State | Gaps |
|---|---|---|
| Role preview | Merged: real home view with synthetic data (inert), menu, hidden features; actor stays the real user | Only home and menu are previewed |
| Task Center | Merged: model, service, `/admin/tasks`, offers, My Tasks, Home tile | Availability is set by each person (AVAILABLE/BUSY/AWAY with date); no push, SMS or email notice |
| Anchored tour | Merged: spotlight, scroll, placement, reduced motion | Only navigation and Help; no workflow tours; no 360px, tablet, RTL or zoom evidence |
| Rooms | Merged: inventory, checklist, home room per section | Period rooms and clash detection merged; no room change history or unavailable-room dates |
| Exams logistics | Merged: paper times, seating, invigilators, admit cards (room, seat, time, serial, reissue), Excel/CSV admit list | No visual seat map, no accommodations, no schedule version history; two candidate sources (enrolled roster and uploaded list) can disagree: pick one authority |
| Academic-year lifecycle | Merged: promotion with review (#136), rollover of sections, teachers and timetable (#142, #143). Open: undo (#144) | Fees rollover, exception report, transfer as its own status |
| Goals, yearly plans, departments, campuses, expansion plan | Merged (#137 to #140) | No notifications; campus-wise staff, fees and attendance not built |
| Public roles page | Merged (#141); Bangla added (`?lang=bn` or the locale cookie, switch link on the page) | Bangla is machine-assisted, needs native review; no Arabic |
| UX, localization | Shell and dashboard in en/bn/ar; newer pages (exams, goals, plans, departments, campuses, promotion) English only | Settings and many admin pages untranslated; full link and button audit; light, dark and RTL browser checks; native Bangla review |
| Release gates | Not started | See "Pilot gate" |

Process note: the release checklist says no new modules before the pilot gate. Several modules landed first. From here, prefer stability, documentation, UX finishing and the pilot gate over new modules.

Update this table after each feature with the merged PR, the CI result and what browser evidence exists.
