# Domain rules

Detailed invariants per domain. Read only the section for the area you are touching. Rules that apply everywhere (tenancy, service pattern, data types) live in `CLAUDE.md`. File locations are in `docs/MAP.md`.


## Guardian access

- Guardian logins reach child data only through `ownChild` in `server/guardian.ts` (membership → `Guardian.studentLinks` → student, every query scoped by `institutionId`). Result snapshots hold the whole class, so only the child's row is projected and `overrideReason` is stripped; teacher notes (attendance, hifz) never leave. A guardian account is one membership per school: a staff member who is also a parent cannot use a guardian link (accepted limitation for the pilot). Guardian pages: `/guardian`, `/guardian/[studentId]` (attendance, invoices, results, timetable, hifz), own SMS consent, notices.

## Attendance

- **Attendance** is immutable after first submit unless a correction reason (≥10 chars) is given; corrections store a before/after diff in `AuditEvent`. First-submit races resolve via the unique index + status filter.

## Students and enrollment

- **Student vs Enrollment**: `Enrollment` is the source of truth; `Student.sectionId` is a denormalized current-section cache. Both are updated in one transaction by `enrollStudent`/`createStudent`/CSV import (`server/students.ts`); enrollment is one row per student per academic year, a transfer edits it.

- **Student lifecycle**: `lastName` is optional (single names). Teachers (`student:read` only) see only students in sections they have an active `TeachingAssignment` for; `student:read-all` roles see everyone. Out-of-scope profiles return not-found. Withdraw sets `Student.status` and the active `Enrollment` to WITHDRAWN (closes `endsOn`, clears `sectionId`); reactivate then re-enroll. Edit/withdraw/reactivate write `AuditEvent`s. Guardians are unique per `{institutionId, phone}` (partial unique index); upsert, never create-then-check. Standalone-Mongo CSV import compensates by deleting what it wrote.

## Messaging (SMS)

- **Messaging**: each school brings its own SMS provider (`MessagingChannel`, one per kind). API keys are AES-256-GCM encrypted (`server/messaging/crypto.ts`, env `MESSAGING_ENCRYPTION_KEY`, institution id as AAD), `select:false` on the model, never returned, logged or audited. Adapters implement `send/status/balance` (`server/messaging/providers.ts`); `FAKE` is blocked in production. Guardians are opt-in (`Guardian.consent`, default false): never send without it. Bangla SMS is Unicode (70 chars/segment): use `smsSegments`. Alerts go through `NotificationJob` (idempotency key, atomic claim, backoff, max 5 attempts, status polling) created by `enqueueAbsenceAlerts` after attendance submit; never send inline. Cron route `/api/cron/notifications` needs `CRON_SECRET` (Bearer).

- **Notices to groups** (`server/notices.ts`, `/admin/communications/notices`): audience ALL / GRADE (current-year sections only) / SECTION; the in-app notice is always created, SMS is optional; one SMS per opted-in phone; nonce-idempotent so a double submit sends once; recipient cap `policy.messaging.maxRecipientsPerNotice` (default 500); `NOTICE` jobs; audit `NOTICE_SENT`; guardians read them on `/guardian`. `notices:send` = leadership + ACADEMIC_COORDINATOR.
- **Due-date fee reminders** (`server/fee-reminders.ts`): daily GitHub Actions workflow `.github/workflows/fee-reminders-cron.yml` calls `/api/cron/fee-reminders`; off until `policy.messaging.feeReminder.enabled`; one SMS per invoice + opted-in phone, unpaid invoices only, `FEE_REMINDER` jobs, per-invoice idempotency so reruns and missed days never double-send. Known gap: a payment recorded after a reminder is queued but before it is sent still gets the SMS.
- **Result-published SMS**: `enqueueResultAlerts` creates `RESULT_PUBLISHED` jobs after publish. Job kinds: ABSENCE_ALERT, RESULT_PUBLISHED, NOTICE, FEE_REMINDER.
- **Workers**: `processInstitutionQueue(institutionId, {now, batch, deadline})` / `processAllQueues` run from cron routes guarded by `checkCron` (`server/cron-auth.ts`, `CRON_SECRET` bearer). Routes set `maxDuration = 60` and the worker stops at a deadline.
- Not built: WhatsApp, per-school message templates.

## Fees

- **Fees**: roles `VICE_PRINCIPAL` joins leadership. `fees:configure` = leadership (late-fee rule, scholarship cap; edited via `updateFeePolicy`, versioned + audited); `fees:write` = leadership + ACCOUNTS (record money); `fees:waive` = leadership + ACADEMIC_COORDINATOR (remit late fee / waive, reason required). Late fee defaults to NONE. Amounts parse with `takaToMinor`, never floats. Models: `FeePlan` (lines, per year, optional class), `Invoice` (line snapshot, unique per student+plan+period, `adjustments` log), `Payment` (immutable, receipt no.), `Counter` (gap-tolerant `INV-`/`R-` numbers via `reserveSeq`). Service `server/invoices.ts`; math in `core/fees/invoice-math.js` (`invoiceSummary`). Late fee is computed from policy on the net principal and frozen (`lateFeeFrozenMinor`) when the invoice settles; paying on/before due date adds none. Payments use a guarded `updateOne` (no overpay, no double-win); discounts capped by `scholarshipCapPercent`; remit ≤ late fee charged; adjustments need a 10+ char reason and write `FEE_ADJUSTMENT` audit. Billing `period` is always `YYYY-MM`; generation only bills active students placed in a section of the plan's academic year (and class). Non-cash references are unique per method (`Payment.refKey`, freed on reversal). Corrections are append-only: `reversePayment` adds a negative `REVERSAL` row (reason, unique per original, `PAYMENT_REVERSED` audit) and reopens the invoice; `voidInvoice` only when nothing is paid (`INVOICE_VOIDED`); both need `fees:reverse` (leadership). A voided invoice still counts as existing, so that student is not re-billed for the same plan and month (intended). A late-fee remit freezes accrual at that day. `collectionSummary` is an aggregation (+ a cursor only for still-accruing late fees). **Closed days**: a due date on a closed day (weekly `calendar.weekendDays` or a dated `SchoolHoliday`) moves to the next open day (`effectiveDueDate`), and closed days add no late days (`lateOpenDays`); overdue means the effective due date is before today. Every `invoiceSummary` call must receive the school calendar (`loadFeeCalendar` in `server/fee-calendar.ts`, `makeCalendar` in core) or two screens will price the same invoice differently. Overdue DB filters use `overdueCutoff(today, calendar)` instead of `today` (exact: due < cutoff ⇔ effective due < today). The written `dueDate` is never changed in the database; an invoice on a closed due date shows a note with the effective date. Fee reminders and the arrears CSV use the effective date too (reminders: queued when the effective due date is within `daysBefore`, text shows it, still once per invoice and phone; CSV has both `Due date` and `Effective due date`). Tests that price late fees must set `calendar.weekendDays: []` or they depend on the weekday they run.

- **Fee statements and arrears CSV**: per-student statement at `/admin/finance/fees/students/[studentId]` (`studentStatement`); arrears CSV at `/admin/finance/fees/arrears` via `exportArrearsCsv` (`fees:read`, cells neutralised against spreadsheet formulas by core `toCsv`, BOM for Bangla in Excel, 20,000-row cap, audit `ARREARS_EXPORTED`).

## Exams, marks and results

- **Exams**: a published result never changes silently. Models: `Subject` (`isCore`), `ClassSubject` (class→subject + default full marks), `Exam` (DRAFT→ENTRY→SUBMITTED→APPROVED→PUBLISHED; `passRule`, `passOverrides`, `resultVersion`), `Assessment` (exam×section×subject, full marks), `MarkSheet` (embedded entries, unique per assessment, editable only while ENTRY), `ResultSnapshot` (append-only; frozen grading scheme + every student's marks/grades), `MarkCorrection`. Services: `server/subjects.ts`, `server/exams.ts` (setup, marks, submit/approve/return), `server/results.ts` (publish, corrections, report card); rules in `core/exams/exam-rules.js` (`computeResult`). Teachers enter marks only for a section AND subject they hold an active `TeachingAssignment` with `subjectId` for (`exams:any-section` roles skip this); a section-wide assignment (no `subjectId`) is the class teacher and owns attendance only. Submit needs a mark, Absent or Exempt for every active student. Default pass rule: failing any subject fails the exam; the exam controller (`exams:publish`) may pick `CORE_ONLY` (uses `Subject.isCore`, falls back to all subjects if none is core) or pass a named student with a reason (`passOverrides`, audited). Absent = 0 and failed; Exempt is left out. Publish (`exams:publish`) claims APPROVED→PUBLISHED and writes snapshot v1 in one transaction (guarded, one winner). After publish only `requestCorrection` (reason) → `decideCorrection` (`exams:publish`) changes marks, writing snapshot v+1 with the FROZEN scheme and a before/after audit. Report card: `/admin/exams/[examId]/report/[studentId]`, language from `Institution.defaultLocale`, RTL for Arabic.

## Timetable

- **Timetable**: `TimetableSlot` (section × weekday × period; unique per section slot, and per teacher slot via a partial index). Weekend days and `calendar.periodsPerDay` (default 7) come from policy. A teacher can be placed only with an ACTIVE subject `TeachingAssignment` for that section. `timetable:write` = leadership + ACADEMIC_COORDINATOR; read via `structure:read` (teachers see only their own periods, guardians via `getChildTimetable`/`ownChild`). Audit `TIMETABLE_SLOT_SET/CLEARED`. No solver, no substitutions.

## Syllabus and books

- **Routine PDFs** (`server/routine-documents.ts` + `server/pdf/routines.ts`, current academic year, ACTIVE sections, no student data so not audited, max 80 sheets): three layouts copied from the school's own sheets. (1) Student class routine `GET /admin/academics/schedule/class-pdf?section=<id|all>[&effect=YYYY-MM-DD]`: rows = days (week starts Saturday), columns = periods (Bangla ordinals ১ম ২য় ৩য়), subject only, a repeated subject prints as a ditto mark, columns trimmed to the periods that class uses, 2 classes per A4. Not for TEACHER role. (2) Teachers, all together `teacher-pdf[?teacher=all][&department=][&effect=]`: rows = teachers, each period split subject | class (joint classes list every class), period times from policy; days that print identically are merged on one page titled e.g. "শনি – বৃহঃ". `?teacher=<membershipId>` or a TEACHER's own request gives that teacher's week (rows = days). A teacher can only fetch their own. (3) Department master `department-pdf?department=<name|all>`: needs `timetable:write` (leadership + coordinator); per department and day-group, rows = sections, cells = subject over teacher. Department = optional `GradeLevel.department` (set in Settings; unset = "General"). Period count/times: `policy.calendar.periodsPerDay` + `periodTimes` via `updateCalendarPolicy` (`settings:write`, versioned + audited, cannot drop below a period in use).
- **Branding / logo**: one `InstitutionLogo` per school (PNG or JPEG only, validated from the bytes by core `inspectLogo`: 400 KB, 48-2000 px, no interlaced PNG, no CMYK JPEG, SVG refused). Bytes `select:false`; upload/replace/remove need `policy:write` (leadership) and audit `LOGO_SET`/`LOGO_REMOVED` with the sha256 only. Served to the school's own signed-in members at `/api/logo` (ETag, private cache, nosniff). Default placement `policy.branding.logoPlacement` (NONE/TOP/WATERMARK/BOTH, versioned + audited via `updateBrandingPolicy`); `?logo=` overrides per print (routines, marksheet, routine, admit cards today). `resolveLogo` returns nothing when there is no logo or placement is NONE; an unreadable image is skipped, never breaks a document. Storage is MongoDB now; it can move to private file storage behind `server/logo.ts` without changing callers.
- **Joint class**: `TimetableSlot.joint`. One teacher + one subject in several sections at the same time. A plain slot is guarded by the partial unique index (`joint:false`); joint rows are checked in `setSlot` (every clash row must be joint with the same subject; race-prone, accepted). Joint needs a teacher; the flag is dropped otherwise. Slots saved before this field existed lack `joint`, so re-save them (or `updateMany({joint:{$exists:false}},{$set:{joint:false}})`) before relying on the teacher index.
- **Syllabus**: `Syllabus` (one per current year × class × subject; chapters `{title, periods}`, dates inside the year, `periodsPerWeek`, optional `totalMarks`) and `Book` (per class × subject). The subject must be mapped to the class (`ClassSubject`). The weekly plan is never stored: core `planSyllabus` lays chapters across `weeksBetween` and `distributeMarks` splits marks (largest remainder, sums exact); a plan that does not fit is saved and flagged with a shortfall. `syllabus:write` = leadership + ACADEMIC_COORDINATOR; read `structure:read`. Audit `SYLLABUS_SAVED`, `BOOK_ADDED`. No model calls; any AI wording must sit on top of this planner as a human-approved draft.

## PDF documents

- **PDF documents**: pdfkit via `server/pdf/kit.ts` (per-script font runs: Josefin Sans (Latin), Hind Siliguri (Bengali), Noto Kufi Arabic (Arabic) from `@fontsource`, read from `node_modules` at runtime, traced in `next.config.mjs` `outputFileTracingIncludes`; `pdfkit` is a server external package). Single-line cells, truncate with an ellipsis. Class marksheet: `GET /admin/exams/[examId]/marksheet[?section=A]` → `server/marksheet-export.ts` (`exams:read`, same section scope as the results page, published snapshot only, audit `MARKSHEET_EXPORTED`, no ranking). Admit cards `GET /admin/exams/[examId]/admit-cards[?section=]` (2 per A4, ACTIVE students, papers of their own section, max 600, audit `ADMIT_CARDS_EXPORTED`) and exam routine `/routine` (no student data, not audited) live in `server/exam-documents.ts` + `server/pdf/exam-docs.ts`; they work from any exam status and print "to be announced" for undated papers (dates are set on the exam page while DRAFT; there is no start time). Labels are en/bn (`server/pdf/labels.ts`, Bangla wording needs a school's review; ar falls back to en). Register new PDF routes in `next.config.mjs` so fonts are traced.

## Hifz (Quran memorization)

- **Calendar / holidays**: `SchoolHoliday` (title, `from`..`to` school-day strings, at most 60 days, unique per school+from+title). `calendar:read` = leadership + coordinator + teacher + accounts; `calendar:set` = owner, admin, principal; add/remove audit `HOLIDAY_ADDED`/`HOLIDAY_REMOVED` with title and range. Remove is `findOneAndDelete({_id, institutionId})`. Core `holidayDaysUntil` counts holiday days that fall on open weekdays (ranges merged), so a holiday over a weekend is not counted twice. Today only the hifz Manzil rotation reads holidays; attendance, fees and exam dates do not.
- **Hifz** (madrasa Quran memorization): `HifzEntry` (student, date, kind SABAQ new lesson / SABQI recent revision / MANZIL older revision, para 1-30, fromPage-toPage within the para, optional mistakes, rating, note; unique per student+date+kind+para+pages). Pages are counted within a para; `policy.hifz` = `pagesPerPara` (default 20), `sabqiDays` (7), `manzilCycleDays` (7), edited by `settings:write` via `updateHifzPolicy` (versioned + audited), read through `hifzSettings` with defaults. Progress is derived only from SABAQ rows (each page counts once, earliest date wins; a para is complete at `pagesPerPara` pages). Core `sabqiPlan` = pages first learned in the last N days (never today); `manzilPlan` = all older pages split evenly over the cycle, today's slice picked by the count of school days (`policy.calendar.weekendDays` are not counted, so no slice lands only on a closed day; on a closed day the last school day's slice shows again; stateless, a missed day shifts nothing; dated `SchoolHoliday` ranges count as closed days too, see Calendar). `hifz:read/write` = leadership + ACADEMIC_COORDINATOR + TEACHER; `hifz:any-section` = leadership + coordinator, teachers only students in sections they are assigned to (out of scope = not found). Service `server/hifz.ts`; pages `/admin/hifz` (class roster + settings) and `/admin/hifz/[studentId]` (due today, record, log). Rows are hard-deleted only with a `HIFZ_ENTRY_DELETED` audit that keeps the whole row. Guardians see their own child's pages, paras and recent rows (no teacher notes) via `getChildHifz`/`ownChild` on `/guardian/[studentId]`. No lines-within-a-page tracking, no AI.

## Admissions (lite)

- **Admissions (lite)**: staff-entered `Application` (child, class applied for, one guardian, note; no documents or photos, and an optional public form (below)). Flow APPLIED → SHORTLISTED → ACCEPTED, with REJECTED/WITHDRAWN (reason ≥5 chars required) and reopen to APPLIED; ENROLLED is reached only by `convertApplication`. `admissions:write` = leadership + ACADEMIC_COORDINATOR (enter, shortlist, withdraw, convert); `admissions:decide` = leadership (accept/reject). A partial unique index stops the same child (normalised name + guardian phone + class + year) being live twice. Status changes are guarded `findOneAndUpdate`s with an `APPLICATION_STATUS_CHANGED` audit. Convert takes a student number (+ optional section of the SAME class), claims a 5-minute `convertLock`, calls `createStudent` (guardian upsert, enrollment), then marks ENROLLED with `studentId` and audits `APPLICATION_CONVERTED`; a failed attempt releases the lock. Service `server/admissions.ts`, page `/admin/admissions`.

## Navigation follows the hierarchy
- The sidebar, phone nav, account-menu shortcuts and account-menu links are built from `permissionMatrix` only (`lib/admin-nav.ts`, `lib/home.ts`, `lib/account-menu.ts`). Never a role list in a component. A link a role may not use is not rendered; the page still checks the permission itself, because hiding is not security.
- A need is one permission or a list where any one is enough. "Institution setup" (`SETUP_NEED`) is shown only to roles that can change something there, not to read-only staff.
- A higher rank never loses a link a lower rank has (test: TEACHER → OWNER). Guardians never enter the staff workspace.
- The account menu is the only place for sign out in the staff shell. "View as" is presentation only (`roles:preview`), a link to `/admin/preview?role=`, never a login as someone else.
- `/admin/profile` writes only the caller's own profile (membership from the session); its redirect after save is one of two fixed paths.

## Question papers
- Marks are computed in code (`checkPaper`), never typed: a paper is `ok` only when every section is valid and the sections sum to `fullMarks`. Submit and approve both re-check.
- Status DRAFT → REVIEW → APPROVED. Edits only in DRAFT, guarded by `version`. Return/reopen needs a reason (≥5 chars) and is audited (`PAPER_RETURNED`/`PAPER_REOPENED`). Only APPROVED prints; a draft preview is marked as a draft.
- Teachers write only for a subject they actively teach in that class (`TeachingAssignment`) and see only their own papers; `papers:any-subject` roles see all. Approval needs `papers:approve`; the author cannot approve their own paper unless OWNER/ADMIN (a one-person school), which is audited with `selfApproved: true`.
- The MCQ answer key is stored but never printed. Every export is audited (`PAPER_EXPORTED`). Logo follows the branding rule.
- Question bank: only APPROVED papers can be banked (reviewed content). Banking upserts by hash (kind + normalised text + options) under a unique index, so repeats and races store one copy; marks are not banked. Bank reads need write access to that class and subject. Removing needs `papers:approve` and is audited.
- Page options (`content.page`) are print layout only: they never change marks or `checkPaper`. Always read them through `pagePrefs()` (missing or bad values fall back to the original A4 landscape two-column look); never trust stored values directly in the renderer.
- BOX questions (writing boxes): the text is the instruction; `cells` and `boxes` are print layout only, never marks. Marks follow the section like SHORT (`marksEach`), `checkPaper` needs the instruction text. Max 20 boxes per item, 30 cells.
- Exam patterns (`patterns.js`): built-in skeletons by class band and subject. Sections, counts, marks and "answer any N" only; questions are empty, so `checkPaper` blocks submit until they are written. All patterns total 100 (test). A pattern never widens who may write: `createPaper` still checks the class, subject and teaching assignment. A school template, when chosen, wins over a pattern. `auto` suggests by class and subject wording and is only a suggestion.
- Paper templates: `papers:template` only. A template holds structure only (items emptied, names blanked), validated by `paperContentSchema`; names are unique per school (case-insensitive, active only). A paper made from a template takes the template's language, layout, time, marks and sections over the form; the marks check still blocks submit until questions fill the structure.
- Student export: `student:export` only (leadership, coordinator). CSV cells are formula-neutralised via `toCsv`; guardian phone and SMS consent are included, so every download is audited (`STUDENTS_EXPORTED`) and school scoped.
- Attendance report: `attendance:report`; teachers get only sections they are assigned to (`attendanceSections`). Only submitted (ACTIVE) sessions count; notes never leave; counts are raw, no policy thresholds. Each download is audited (`ATTENDANCE_EXPORTED`).
- Collection report: `fees:read`. Lists payments and reversals by `paidOn`; reversals are negative lines, so the net equals the cash book. Integer paisa converted with `minorToDecimal`; every download audited (`COLLECTION_EXPORTED`).
- Private files: bytes live in a PRIVATE S3-compatible bucket, never public. Object key is `<institutionId>/<random>` generated server-side; every read/delete looks the `StoredFile` row up by `{_id, institutionId}` first. Type comes from the bytes (PDF/PNG/JPEG only, ≤5 MB), never from the client; SVG/HTML refused. Download is a 302 to a 60-second signed URL and is audited (`FILE_DOWNLOADED`); upload and delete are audited. Row is written before the bytes and removed if the upload fails; delete flips ACTIVE→DELETED once (guarded), then removes the object best-effort. Credentials are env only (`STORAGE_*`).
- Public admission form: the only unauthenticated write. Disabled unless `policy.admissions.publicForm.enabled` AND `PUBLIC_FORM_SECRET` is set; a disabled or unknown school looks identical. Defences, in order: honeypot, HMAC token bound to the school (3 s to 2 h old), per-IP-hash (5/hour) and per-school daily limits (`RateLimit`, fixed window, TTL), zod validation with a required consent tick, class and year checked against the school. Duplicates (same child, guardian phone, class, year) and honeypot hits return the same success message, so the form never reveals who applied. Rows are `source: PUBLIC`, status APPLIED, `consentAt` set; staff review them like any other application. The institution comes from the slug only; no client id is trusted. Raw IPs are never stored.

## SMS delivery states

- A job is sent at most once unless a person decides otherwise. When the outcome is unknown (stale `SENDING` after 5 minutes, timeout or connection reset, a 200 with an unreadable body) it becomes `UNCERTAIN` and is never claimed again by the worker. Only a failure to connect (`ECONNREFUSED`, `ENOTFOUND`, `EAI_AGAIN`, connect timeout) or a 5xx is retried automatically.
- `resolveUncertain` (permission `notices:send`) moves it to `QUEUED` (resend, guardian may get it twice) or `FAILED` (dismiss) with a guard on `status: UNCERTAIN`, so two clicks settle it once. Audit `NOTIFICATION_RESENT` / `NOTIFICATION_DISMISSED` holds kind only, no phone or text.

## Offline attendance

- Only new submissions are queued (`packages/core/src/attendance/offline-queue.js`), never corrections. The queue holds `actorKey` (membership id), section, date, student ids and statuses: no names.
- An item is sent only by the membership that queued it (`pendingFor`), so a second person on the same phone never sends it. Newer item for the same person, section and day replaces the older. Max 30 items, dropped after 3 days.
- The server stays the judge: every send goes through `submitAttendance` (assignment, roster, future-date, correction rules). A refused item becomes REJECTED and is shown with the reason; it is never retried forever or overwritten silently.
- `submitAttendance` is replay-safe: an identical resubmission of an ACTIVE register returns `ok` with `replayed: true`, no write, no audit. A different register still needs a correction reason.
- The service worker still caches no pages or school data.

## Rich text in papers

- Syntax: `**bold**` and `++underline++`, in question text, part text and MCQ options. Not `_` (`______` is the fill-blank). No italic or alignment (no italic font faces).
- Markers format only when paired; a lone or unmatched marker prints literally. `parseMarkup`/`toggleMarker`/`stripMarkup` live in `packages/core/src/papers/markup.js`.
- The PDF engine carries styles as four private-use control characters (U+E000..U+E003) made only by `richText()` in `server/pdf/kit.ts`; any such character already in user text is stripped first, so input cannot forge formatting. Wrapping re-opens styles per line.
- Question-bank hash and the bank/remake labels ignore markup (`stripMarkup`), so formatting never creates a duplicate question.

## Notices and SMS wording

- Custom SMS wording allows only `{school}`, `{title}`, `{body}`; any other token is rejected so parents never see raw braces. Custom wording is capped at 4 segments (cost). SMS still goes only to opted-in guardians, one per phone, through `NotificationJob`.

## Branding: platform mark vs school logo

- The SchoolOS mark is for the product itself (landing, auth, install icon, empty states). Every generated school document uses only the school's logo (`resolveLogo`); never put the platform mark on a PDF, notice or the public admission form.
- A school with no logo shows the platform mark as the sidebar fallback, never a generic letter.

## PWA and service worker

- `public/sw.js` may cache only hashed `/_next/static/` files, `/pwa-icon/` and the `/offline` page. Never pages, `/api/*`, server actions or anything school-specific: a shared phone must not keep child data after sign-out. `tests/pwa.test.ts` guards this.
- The install icon is generic. The school logo is private to its members (`/api/logo`) and is not used in the manifest.

## AI drafts

- A provider receives class, subject and book names only. Never student, guardian or staff data.
- Output is zod-validated (`aiSyllabusOutputSchema`: chapters and periods). Dates, marks and the weekly plan stay code.
- An `AiDraft` is never live. Approval claims it once (`status: DRAFT` guard), then saves through the normal service with the human's edits; a failed save restores DRAFT. Approve, reject and create are audited (`AI_DRAFT_*`, no prompt text).
- Budget: reserve one request with a guarded upsert on `AiUsage` (unique `institutionId+period`) before calling the provider; release on provider failure. Limit is platform env, not school data.
- Real providers come from env (`AI_PROVIDERS`, in order: `openrouter`, `gemini`, `compat`). Each needs its key and a model id set by the owner; models are never guessed. Any failure (network, timeout, HTTP error, empty or unparseable answer, or an answer the zod schema refuses) moves to the next provider; only when all fail does the user see "The AI provider failed" and the monthly request is released. One request counts once however many providers were tried.
- `AI_<NAME>_ZERO_RETENTION` is false unless the owner sets it after reading that provider's terms. Free tiers normally keep and reuse prompts, so they are NOT zero retention. Exam questions (remake) go only to zero-retention providers (`examOnly()`); free providers are skipped for them even when listed first, and with none approved the user sees "not approved for exam questions". Syllabus drafts (class, subject, book names) may use any provider. OpenRouter with the flag on also sends `provider: { zdr: true, data_collection: "deny" }`.
- Provider errors keep a short code only (`http_429`, `timeout`...), never a response body (it can echo the prompt). Keys are env only, never logged or audited. Audit records `provider`, `model` and `fallbackFrom` (names and codes). Prompts treat everything inside `<data>` as material, not instructions.
- The FAKE provider is refused in production unless `ALLOW_FAKE_AI=true`. Permissions `ai:use` and `ai:approve` are separate keys.

## Product tour

- Content is fixed text with no school, student, fee or message data. Stops come from the same area list as the menu (`tourStops(role, areas)`), so a role never sees a stop for a page it cannot open.
- State is per membership (`UserTour`, unique per institution, membership and tour). Writes are guarded: progress only applies while `IN_PROGRESS`; "explore on my own" only inserts; replay is the only way back to `IN_PROGRESS`.
- The tour never submits forms or navigates by itself; Esc pauses; skipping or finishing never blocks the app. A new `TOUR_VERSION` is never forced on a returning user.
- Exam questions are unreleased content. A provider receives them only if it declares `zeroRetention`; otherwise `suggestRemake` refuses. Remake is suggest-only: marks, part marks and the MCQ key are re-applied from the original in code, the paper changes only when the teacher saves, and the audit event (`AI_ITEM_SUGGESTED`) holds no question text. Permission `ai:remake` (teachers included) plus the paper's normal write checks.

## Staff tasks
- Permissions: `tasks:manage` (OWNER, ADMIN, PRINCIPAL, VICE_PRINCIPAL: create, invite, withdraw, release, cancel, see all) and `tasks:work` (those plus ACADEMIC_COORDINATOR, TEACHER, ACCOUNTS: see and answer their own). The founder is OWNER; no new role.
- `assigneeMembershipId` is set only by an explicit accept. An invitation sets `offer` and status AWAITING, never the assignee. Declined, withdrawn or expired offers return the task to UNASSIGNED.
- Accept and decline are single guarded `findOneAndUpdate` calls (status AWAITING, offer is this member, offer not expired). Of two simultaneous accepts only one write matches. Invite/withdraw/release use a status filter, invite also a `version` check.
- Invitees must be active members of the same school with `tasks:work`. Staff never see tasks addressed to someone else; not-found is returned instead of "forbidden".
- Offers last 7 days (`TASK_OFFER_DAYS`); expiry is checked at accept time, there is no sweeper yet.
- Every change appends to `Task.events` and writes an `AuditEvent` (`TASK_*`). Decline/release reasons are at most 200 characters and kept in `events` only, not in the audit metadata except the release reason.
- Overdue is derived from `dueDay` (Asia/Dhaka school day) and unfinished status, never stored. Availability is not collected: the staff list returns `availability: null` ("not set").
- Not built: recurring tasks, comments, attachments, in-app/SMS notification of an offer (the UI PR shows a pending-offer count), workload scoring.

## Role preview
- `roles:preview` (OWNER, ADMIN, PRINCIPAL) plus `ROLE_RANK` decide who may preview whom: strictly lower rank and a role with a real workspace (`PREVIEW_SUPPORTED`). Rank is defined in `packages/core/src/roles/preview.js`, never inferred from permissions.
- Preview is presentation only: the page uses the real actor for every check, reads no tenant records, has no forms or actions. The target role comes from the URL and is checked with `canPreview` on every request; anything else is not-found.
- Every view writes `ROLE_PREVIEW_VIEWED` (target role only, no content). Impersonation (acting as a person) is not built and would need its own audited feature.

## Rooms
- A Room is a physical resource, never a Section. Linking comes later and must not merge them.
- `rooms:read` (leadership, coordinators, teachers); `rooms:write` (leadership, coordinators) covers create, edit, retire and inspect.
- One name per school, case-insensitive (unique `institutionId + nameKey`). The responsible staff member must be an active non-guardian member of the same school.
- Edits carry the loaded `version`; a stale form is refused. Audit holds before/after of name, capacity and layout. Retire hides, never deletes; history stays.
- `RoomInspection` rows are append-only. The result is READY only when all `ROOM_CHECKLIST` items are ticked, stored with the row; `Room.status` and `lastInspection` are a snapshot of the newest one. The checklist is operational guidance, not a safety certification; UI text must say so.

## Admit cards from a list

- The uploaded list (.xlsx or .csv, 1 MB, 600 rows) is read in memory, printed and dropped. Names are never stored or audited; the audit event `ADMIT_CARDS_FROM_LIST` holds the count only.
- Only `exams:any-section` roles use it; the exam must belong to the school. It does not check that listed people are enrolled, so it is a printing aid, not a record.
- The logo follows the shared rule (`resolveLogo`, `topLogo`, watermark automatic, `?logo` is not exposed here yet: school default applies).
- Real student lists are real child data: use only after the PDPA review (see CLAUDE.md).
## Exam seating

- One seat per candidate per exam and one candidate per seat: unique `{institutionId, examId, studentId}` and `{institutionId, examId, roomId, row, column}`. Moves are guarded by those indexes, not by a read.
- Only `exams:write` roles change seating; the plan lists names, so only `exams:any-section` roles read it. A published exam cannot be re-seated.
- Rooms must belong to the school, be active and have a rows × columns layout. Seats per room = min(rows × columns, capacity). Too few seats refuses the whole plan; nothing is half-saved.
- A room cannot hold two exams at overlapping timed papers on the same date. Untimed papers are not compared.
- Regenerate replaces the plan atomically with its audit event; every generate, move and clear is audited.

## Exam invigilators

- A duty is one active non-guardian, non-student member of this school in one seated room for one of the exam's timed paper slots. Untimed papers give no slot.
- One person cannot hold overlapping duties on a date across the whole school, in this or another exam. Several people may share a room and slot. Unique index stops exact duplicates under a race.
- Only `exams:write` roles assign, remove or list duties. A published exam's duties are locked. Assign and remove are audited.

## Admit card serial and reissue

- One `AdmitCardIssue` per student per exam (unique index), serial unique per school. The serial is derived (school, exam, student), so a reprint keeps it; `issueCount` is raised by an upsert on every print, so concurrent prints never create two rows.
- The serial tells a card from a copy; it is not a secret and proves nothing alone.
- Room and seat appear only when the exam has a seating plan; times only for papers that have them.

## Goals

- A goal belongs to one person (`membershipId`) for one week (key = the Saturday it starts, week = Saturday to Friday, Asia/Dhaka) or one month (`YYYY-MM`). Only this and the next period can be written; past ones are history.
- Unique per person, period and normalised title, so setting it twice (or assigning twice) changes nothing. Assigning uses upserts with `$setOnInsert`.
- `goals:own` (all staff roles) sets own goals. `goals:assign` (owner, admin, principal) may also set goals for people of strictly lower rank (`ROLE_RANK`), for one role or chosen people of this school. Never for the same or higher rank, never across schools.
- Only the owner ticks a goal done (guarded by owner and school). A person removes their own open goal; a leader removes an open goal they assigned. Done goals are never deleted. Assigning and removing assigned goals are audited; ticks are not.
- Saturday prompt and the same-week-last-year recap are computed on view, not sent. Push/SMS/email reminders need a scheduler and are not built.
## Year-end promotion

- Only `promotion:manage` (owner, admin, principal). The new year must start after the old one; the section must belong to the old year; targets must be active sections of the new year: next class for PROMOTE, same class for RETAIN. Only the last class can GRADUATE (status ALUMNI). WITHDRAW sets the student and enrollment to WITHDRAWN.
- Results only suggest (latest published exam of that class and year; no result = no suggestion). A person decides; every active student of the section needs one decision or nothing is applied.
- Each student moves only if their enrollment in that section and year is still ACTIVE (guarded `updateOne`, expects one change). One enrollment per student per year (unique index) stops double moves. All in one transaction; on standalone Mongo (no transactions) a failure midway can leave earlier students moved: reload and apply the rest.
- Audit `PROMOTION_APPLIED` holds counts and student ids per decision. Old enrollments are COMPLETED with the old year end date, never deleted.

## Yearly goals and monthly plans

- `plans:set` (owner, admin, principal) writes yearly goals and monthly plans and moves a plan DRAFT to ON_BOARD (push to the front board) and ON_BOARD to CLOSED. Each move is a guarded `findOneAndUpdate` on the expected status. `plans:work` (those plus vice principal) reads board plans and hands out goals.
- One plan per academic-year month (unique index); the month must lie inside the year. Edits need the current `version`; a closed plan cannot be edited. Edits and status moves are audited with before/after where it matters.
- A vice principal never sees drafts or yearly goals: queries add `status: ON_BOARD` for roles without `plans:set`.
- Plan goals are `Goal` rows (period MONTH, key = plan month, `planId` set). Only for staff of strictly lower rank, same school, plan on the board, and only in the plan's month or the month before. Upsert on person, month and title, so repeating adds nothing. Only the owner of a goal ticks it.
- Progress is never stored: counted from Goal rows by `planId` (done over total). A yearly goal sums its linked plans. No goals handed out means 0 percent, "not measured".

## Departments

- A department is the free-text `department` on a class (GradeLevel); there is no separate Department record yet. Student counts come from ACTIVE enrollments in the chosen academic year, grouped by the section's class. Classes without a department are listed apart so totals still add up.
- A department goal is a number to reach in one academic year. Only `departments:set` (owner, admin, principal) creates one, and only for a department name that exists on a class of this school. `departments:update` (leadership and coordinators) records progress.
- Progress changes need the version seen, push a dated update (kept to the last 50) and write an audit event with before and after. Percent is capped at 100; a department's progress is the plain average of its goals' percents, or "no goal" when it has none.


## Campuses and expansion

- A section belongs to at most one campus (`Section.campusId`). Setting it needs `campuses:set` and a campus of this school that is ACTIVE; both ids are checked against the school, and the change is audited with before and after.
- Student counts per campus are ACTIVE enrollments of the current year, grouped by the section's campus. Sections with no campus (or an unknown one) are shown as "No campus set" so totals add up.
- Campus names are unique per school. Reading needs `campuses:read` (leadership); writing needs `campuses:set` (owner, admin, principal), so vice principals see but do not change the plan.
- An expansion step has a status PLANNED, IN_PROGRESS or DONE. Changes need the version seen and are audited before and after. Overdue = not done and due day before today (Asia/Dhaka). Progress = done steps over all steps, or "no steps" when empty.

## Roles page (public)

- Adding a key to `permissionMatrix` also needs a label in `ACCESS_AREAS` (`packages/core/src/roles/access.js`); the core test `uncoveredPermissions` fails otherwise. Removing a key needs its label removed (`staleLabels`).
- The page shows only role names, plain labels and limits. No school data, ids or counts are ever read for it. `ROLE_INFO.limits` are hand-written: update them when a role's scope rule changes.

## Year rollover

- Needs `promotion:manage`. Both years must belong to the school and differ; the new year must not be archived. Archived sections are not copied.
- Writes are upserts on natural keys (section: year, class, name; assignment: teacher, section, subject, ACTIVE), never create-then-check, so a repeat run changes nothing.
- A section-wide teaching assignment (class teacher, owns attendance) must have no `subjectId` field at all: attendance looks for `$exists:false`. The upsert matches it with an operator so a null is never written.
- Only ACTIVE memberships keep their assignments. Students, timetable and exams are not copied here.
- Timetable copy is opt-in. A period lands only in a section that exists in the new year, with a subject of this school, upserted on section, weekday and period. Its teacher is kept only with an ACTIVE subject assignment in that new section and no clash at the same weekday and period (joint classes may share); otherwise the period is copied without a teacher so the unique teacher index can never fail the run.

## Promotion undo

- Needs `promotion:manage` and a reason of at least 10 characters. Works from the `PROMOTION_APPLIED` audit event of this school; the event's student lists say who moved where. One undo per promotion (`PROMOTION_UNDONE` with `undoes`).
- All checks run before any write: each promoted or retained student must still have an ACTIVE new-year enrollment in the recorded section, and no attendance may exist for them in that section from the new year's start. Writes then use guarded filters (status and section), and a changed row aborts with "MOVED".
- On standalone MongoDB there is no transaction, so a MOVED abort mid-way can leave part of a section restored; the message tells the user to reload and check.

## Exam accommodations

- One row per (exam, candidate, kind), unique index, upserted. Candidate must be ACTIVE and in a section of the exam; only `exams:write`, never on a PUBLISHED exam. Only FRONT_ROW changes seating (`autoSeat` places those candidates first); other kinds are records for the room sheet. Every set/remove writes an audit event.

- Seating audience: each chosen room is ALL, MALE or FEMALE for one plan (unknown values count as ALL). Students without `gender` only sit in ALL rooms. Gender is never required and never guessed from names.

## Exam candidates

- The candidate list of an exam is computed, never stored: ACTIVE students whose current section has a paper in the exam (`examCandidates`). Seating, admit cards and accommodations use only this. A seat row of a student who is no longer a candidate is ignored (not shown, no card detail) and reported as a gap until the plan is generated again; a candidate without a seat is also reported. Imported admit-card lists are an exception path and never change this list.
## Period rooms

- A timetable period uses its own `roomId` when set, else its section's home room. Two periods may use one room at the same weekday and period only if all of them are joint classes (same rule as the rooms page check; `roomClashes` and `roomChecks` agree).
- Saving a period checks the room (active, this school) and the clash against the whole week-hour, including sections whose home room is that room. A plain explicit room is also guarded by a partial unique index (non-joint). Too many students for the room is a warning, not a block.
- Rollover keeps a period's room only if it is still active and free; otherwise the home room applies.
- Language: new user-facing text is Bengali only (no English or Arabic duplicates) until the user says otherwise.
## Navigation

- `AREAS` in `lib/admin-nav.ts` is the one menu. `tests/nav-audit.test.ts` fails if an item has no page, if a role sees an item whose page would refuse it (page `requirePermission` stricter than the item's permission), if a page has no guard, if a label is missing in a language, or if any literal `/admin/...` link in code points nowhere. Adding a page: add the menu item, the label in all three languages, and the page's `requirePermission` matching the item.
## Staff availability

- Declared by the person, never inferred from being signed in. Each person sets only their own (`tasks:work`); one row per membership, upserted, audited with before and after (`STAFF_AVAILABILITY_SET`).
- States: AVAILABLE, LIMITED, AWAY. AWAY needs an `until` school day; `until` must be a real date, today or later. A row whose `until` has passed counts as AVAILABLE again. No row shows "not set", never "available".
- Leaders (`tasks:manage`) see availability and workload (accepted open tasks, offers awaiting an answer) in the staff list and the invite picker. It is information only: an invitation to someone who is away is not blocked.
## Role preview and home tiles

- Home tiles are built by the pure `buildKpis(role, data, t)` in `apps/web/lib/kpis.ts`. The real dashboard fetches numbers only for tiles the role may open and passes them in; the preview passes `SAMPLE_KPI_DATA`. A new tile is added in `buildKpis` (and `getKpis` for its query), never in a page.
- The preview must stay read-only: it reads no school records, has no forms, and its sample home page sits in an `inert` box so no link or button inside can be used. Sample numbers must never be built from real ids or counts.
- Every English label, area, role summary and limit in `roles/access.js` also needs Bangla in `roles/access-bn.js`; the core test fails otherwise. Bangla wording is machine-assisted until a native speaker reviews it.

## Bulk writes

- All multi-row writes use `tenantBulkWrite`. Supported: insertOne, updateOne/Many (operator updates only), replaceOne, deleteOne/Many. Every filter, inserted document and replacement carries the single institution (ObjectId or 24-hex string, never an operator); `$set`/`$setOnInsert`/`$unset` may not change `institutionId`.

## Gender data

- Optional MALE/FEMALE only; never guessed from a name. Used for boys/girls exam rooms. An unknown word in an import is a row error, empty stays unset. Application gender moves to the student on conversion.
## In-app notices

- A notice is created inside the transaction of the change it reports (`addNotice`), so it exists only if the change does. It stores the kind and task title, never message text or contact details; wording is built when shown. Recipients see only their own (`institutionId` + `recipientMembershipId`); read marks are guarded (`readAt` not set) and own-only. Never notify the actor about their own action. Rows expire after 90 days. External channels (SMS, email) are separate and follow the messaging consent rules.

- Task completed/cancelled/due notes follow the same rules as other in-app notes (own action never notifies, written in the same transaction). The due reminder claims the task for the day (`dueRemindedOn != today`) before writing the note, so a re-run or second runner adds nothing.

