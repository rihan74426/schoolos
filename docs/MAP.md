# Project map

Read this first, then open only the files for the area you touch. Rules that apply everywhere: `CLAUDE.md`. Per-domain invariants: `docs/DOMAIN-RULES.md`. Goals and plan: `docs/PROJECT.md`. What is done and open: `docs/PROGRESS.md`. Pilot release gate: `docs/RELEASE-CHECKLIST.md`.

## Request flow (every feature follows it)

```
page / form  →  app/**/actions.ts  (requirePermission, thin)
             →  server/<domain>.ts (zod validate, scoped query, audit, withOptionalTransaction)
             →  @schoolos/db models (tenantPlugin: every filter has institutionId)
rules/maths/schemas/permissions live in @schoolos/core (no DB, no Next)
```

Downloads (PDF/CSV) and cron are `route.ts` files that call the same services.

Performance diagnostics: `apps/web/server/perf.ts` logs named read durations when `SCHOOLOS_PERF_LOG=1`. See `docs/PERFORMANCE.md` for the repeatable browser/hosting checks.

## Repo layout

| Path | What |
|---|---|
| `apps/web` | Next.js 16 App Router, TypeScript. `app/` routes, `server/` services (`server-only`), `components/admin` + `components/ui`, `tests/` service tests |
| `packages/core` | Plain JS (ESM). zod schemas, permission matrix, pure rules, policy schema. `src/index.js` is the only export surface |
| `packages/db` | Plain JS. Mongoose models in `src/models`, `tenant-plugin.js`, `connectDb`, `withOptionalTransaction` |
| `packages/i18n` | en/bn/ar message tables: nav, pages, PDFs, tour, notices and server action messages (`msg_*`); all visible text goes through it |
| `apps/mobile` | Expo scaffold, FROZEN. Do not touch |
| `docs/` | This map, rules, plan, progress, specs, later-scope notes |
| `.github/workflows` | `ci.yml`, `notifications-cron.yml`, `fee-reminders-cron.yml`, `task-reminders-cron.yml` |

## Domains → where things live

Core path = `packages/core/src/<dir>/`; model = `packages/db/src/models/<Name>.js`; service = `apps/web/server/<file>.ts`; routes under `apps/web/app/`.

| Domain | Core | Models | Service | Routes |
|---|---|---|---|---|
| Auth, tenancy, roles | `permissions` | Institution, Membership, Invitation, AuditEvent | `auth.ts`, `bootstrap.ts`, `invitations.ts`, `staff.ts` | `/sign-in`, `/onboarding`, `/join/[token]`, `/admin/select-school`, `/admin/welcome`, `/api/webhooks/clerk` |
| Policy and setup | `policy`, `setup`, `grading`, `schemas.js` | InstitutionPolicy, GradingScheme |
| Branding (logo) | `branding` | InstitutionLogo | `logo.ts`, `pdf/kit.ts` (`topLogo`, watermark) | `/admin/settings/branding`, `/api/logo` (also shown in the admin shell and guardian header via `components/school-logo.tsx`) | `policy.ts`, `setup.ts`, `dashboard.ts` | `/admin/settings/*`, `/admin/dashboard` |
| Product tour | `tour` | UserTour | `tour.ts`, `packages/core/src/tour` | admin shell (`components/admin/tour.tsx`), `app/admin/tour-actions.ts` |
| Staff tasks | `tasks` | Task, InAppNotice | `tasks.ts`, `inapp.ts`, `packages/core/src/tasks` | `/admin/inbox` (bell in the header), `/admin/tasks` (`app/admin/tasks`, `components/admin/task-card.tsx`), Home tile "Task offers" |
| Rooms | `rooms` | Room, RoomInspection | `rooms.ts`, `packages/core/src/rooms` | `/admin/rooms` (`app/admin/rooms`, `components/admin/room-card.tsx`) |
| Goals | `goals` | Goal | `goals.ts`, `packages/core/src/goals/goals.js` | `/admin/goals`, dashboard tile |
| Plans | `goals` | YearGoal, MonthPlan, Goal | `plans.ts`, `packages/core/src/plans/plans.js` | `/admin/plans`, `/admin/plans/<planId>`, dashboard tile |
| Promotion undo | `promotion-undo` | Enrollment, Student (reads AuditEvent, AttendanceSession) | `promotion-undo.ts`, `packages/core/src/promotion/promotion.js` | `/admin/promotion` (bottom card) |
| Year rollover | `rollover` | Section, TeachingAssignment, TimetableSlot (reads AcademicYear, Membership, Subject) | `rollover.ts`, `packages/core/src/promotion/rollover.js` | `/admin/promotion` (step 1) |
| Roles page | (none) | reads `permissionMatrix` only | `packages/core/src/roles/access.js` (labels, `ROLE_INFO`, `roleAccess`, `accessGrid`) | `/roles` (public) |
| Holidays | `holidays` | SchoolHoliday | `holidays.ts`, `packages/core/src/calendar/holidays.js` | `/admin/calendar` |
| Campuses | `campuses` | Campus, ExpansionMilestone (reads Section, Enrollment, GradeLevel) | `campuses.ts`, `packages/core/src/campuses/campuses.js` | `/admin/campuses` |
| Departments | `departments` | DepartmentGoal (reads Enrollment, Section, GradeLevel) | `departments.ts`, `packages/core/src/departments/departments.js` | `/admin/departments` |
| Year-end promotion | `promotion` | Enrollment, Student | `promotion.ts`, `packages/core/src/promotion/promotion.js` | `/admin/promotion`, `/admin/promotion/<sectionId>` |
| Admit cards from a list | `exams` | none (list is not stored) | `admit-list.ts`, `pdf/admit-card-list.ts`, `packages/core/src/exams/admit-list.js` | `/admin/exams/<id>/admit-list` (page + `pdf` route) |
| Exam seating | `exams` | ExamSeat, ExamAccommodation | `seating.ts`, `candidates.ts`, `packages/core/src/exams/seating.js` | `/admin/exams/<id>/seating` |
| Admit card issues | `exams` | AdmitCardIssue | `exam-documents.ts` (`admitSerial`, `issueDetails`) | admit-cards PDF route |
| Exam invigilators | `exams` | InvigilationDuty | `invigilation.ts`, `packages/core/src/exams/invigilation.js` | `/admin/exams/<id>/seating` |
| Setup journey | `setup` | (reads many) | `setup.ts`, `packages/core/src/setup` | `/admin/setup` |
| Structure | `structure` | AcademicYear, Campus, GradeLevel, Section, TeachingAssignment | `structure.ts` | `/admin/settings/academics`, `/admin/settings/team` |
| Students, guardians | `students` | Student, Guardian, Enrollment | `students.ts` | `/admin/students`, `/admin/students/[studentId]`, `/admin/students/import` |
| Admissions (lite) | `admissions` | Application | `admissions.ts` | `/admin/admissions` |
| Attendance | `attendance` | AttendanceSession | `attendance.ts` | `/admin/academics/attendance` |

Server action messages: services and actions still return English text. `msg_*` keys in `packages/i18n` hold the translations; the root layout passes the (English, local) pairs to `ActionMessages` (`components/action-messages.tsx`) and `ActionForm`, the invite form, notice composer and onboarding form translate what they show (`lib/action-msg.ts`: exact match ignoring a trailing full stop, or a template with `{name}` values). Unknown text shows as written. To cover a new message add a `msg_` key (English text must equal the string in code; `tests/action-msg.test.ts` checks it still appears in the source). English sends no pairs.

Tour text: stops from `packages/core/src/tour/tour.js`, translated by `apps/web/lib/tour-text.ts` from `tour*` keys in `packages/i18n/src/index.js`, labels passed to `components/admin/tour.tsx` by `admin-shell.tsx`. A new stop or role note needs its keys in all three languages (`tests/tour-text.test.ts` enforces it).

Offline attendance: queue logic `packages/core/src/attendance/offline-queue.js`, browser storage `apps/web/lib/offline-attendance.ts`, sender `components/admin/offline-sync.tsx` (mounted in `admin-shell.tsx`), roster fallback in `roster-client.tsx`.
| Timetable | `timetable` | TimetableSlot | `timetable.ts`, `routine-documents.ts`, `pdf/routines.ts` | `/admin/academics/schedule` (+ `class-pdf`, `teacher-pdf`, `department-pdf`) |
| Syllabus, books | `syllabus` | Syllabus, Book | `syllabus.ts` | `/admin/academics/syllabus` |
| AI question remake | `ai` | AiUsage | `ai-paper.ts` | `/admin/papers/[paperId]` (editor panel) |
| AI syllabus drafts | `ai` | AiDraft, AiUsage | `ai-syllabus.ts`, `ai/provider.ts` (chain and fallback), `ai/providers.ts` (OpenRouter, Gemini, compat), `ai/prompts.ts` | `/admin/academics/syllabus` (Draft with AI) |
| Exams, marks, results | `exams` | Subject, ClassSubject, Exam, Assessment, MarkSheet, ResultSnapshot, MarkCorrection | `subjects.ts`, `exams.ts`, `results.ts` | `/admin/exams/**` |
| Exam PDFs | | | `marksheet-export.ts`, `exam-documents.ts`, `pdf/` | `/admin/exams/[examId]/{marksheet,admit-cards,routine}` |
| Fees | `fees`, `export` | FeePlan, Invoice, Payment, Counter | `fees.ts`, `invoices.ts`, `fee-calendar.ts` | `/admin/finance/fees/**` |
| Messaging | `messaging`, `notices` | MessagingChannel, NotificationJob, Notice | `messaging.ts`, `messaging/`, `notifications.ts`, `notices.ts`, `fee-reminders.ts`, `cron-auth.ts` | `/admin/communications/**`, `/api/cron/*` (incl. `latency`: region/DB round-trip probe, see PERFORMANCE.md) |
| Question papers | `papers` | Paper | `papers.ts`, `pdf/paper.ts`, `lib/paper-text.ts`, `components/admin/paper-editor.tsx` | `/admin/papers`, `/admin/papers/[paperId]` (+ `pdf`) |
| Account menu and profile | `staff` | Staff | `staff.ts`, `lib/account-menu.ts`, `components/admin/account-menu.tsx` | header menu, `/admin/profile` |
| Paper templates | `papers` | PaperTemplate | `papers.ts` | `/admin/papers` |
| Exam patterns (built in) | `papers` | none (code) | `packages/core/src/papers/patterns.js`, `papers.ts` `createPaper` | `/admin/papers` (pattern choice) |
| Question bank | `papers` | Question | `question-bank.ts` | `/admin/papers/bank` |
| Student export | `student` | | `student-export.ts` | `/admin/students/export` |
| Attendance report | `attendance` | | `attendance-report.ts` | `/admin/reports`, `/admin/reports/attendance` |
| Fee collection report | `fees` | | `fee-report.ts` | `/admin/finance/fees/collection` |
| Daily cash book | `fees` | Payment (reads Invoice, Student), CashClose, CashDayGuard | `cash-book.ts`, `cash-close.ts` | `/admin/finance/fees/cash-book` |
| Private files | `files` | StoredFile | `files.ts`, `storage/s3.ts` | `/api/files` (POST), `/api/files/[fileId]` (GET 302, DELETE) |
| Public admission | `admissions` | Application (`source`), RateLimit | `public-admission.ts`, `rate-limit.ts` | `/apply/[slug]` (public) |
| Hifz | `hifz` | HifzEntry | `hifz.ts` | `/admin/hifz/**` |
| Guardian portal | | | `guardian.ts` | `/guardian`, `/guardian/[studentId]` |
| Deferred stubs | `hostel`, `ranking`, `scheduling` | | | `/admin/hostel`, `/admin/reports`, `/admin/academics/grading` (ComingSoon) |

Other helpers: `server/dates.ts` (`todayInDhaka`, `isRealSchoolDate`), `server/origin.ts`, `components/admin/action-form.tsx` (form + `{ok,message}` state), `admin-shell.tsx` (nav; each item has a permission), `timetable-grid.tsx`, `session-buttons.tsx`.

## Permissions

All in `packages/core/src/permissions/permissions.js` (`permissionMatrix`, `can(role, action)`). Roles: OWNER, ADMIN, PRINCIPAL, VICE_PRINCIPAL (leadership), ACADEMIC_COORDINATOR, TEACHER, ACCOUNTS, GUARDIAN, STUDENT. A test asserts GUARDIAN holds no admin permission. Teachers are limited by `TeachingAssignment`, not by the matrix alone.

## Policy (data, not code)

`InstitutionPolicy.policy` blocks: `attendance`, `fees`, `hostel`, `ranking`, `calendar` (`weekendDays`, `periodsPerDay`), `messaging` (`maxRecipientsPerNotice`, `feeReminder`), `hifz` (`pagesPerPara`, `sabqiDays`, `manzilCycleDays`), `gradingSchemeKey`. Schema: `packages/core/src/policy/institution-policy.js`. Updaters in `server/policy.ts` are versioned and audited. A policy saved before a block existed falls back to schema defaults.

## Add a feature: checklist

1. Branch off the current stack head (`CLAUDE.md` workflow).
2. Core: schema + pure rules + tests; export from `packages/core/src/index.js`; add permission keys.
3. DB: model with `tenantPlugin`, unique/partial indexes for every "only once" rule; export from `models/index.js`.
4. Service: zod parse → scoped lookups of every related id → guarded writes → `AuditEvent` in the same `withOptionalTransaction`.
5. Action (permission) and page; nav item + i18n label if it is a top-level page; `ComingSoon` removal.
6. Tests: pure ones in core; service tests in `apps/web/tests` must cover school isolation, role denial, bad/operator ids, and the race the index guards.
7. PDF route? register it in `next.config.mjs` `outputFileTracingIncludes`.
8. Typecheck + lint + tests; update `docs/PROGRESS.md`, this map if you added a model/route/service, `docs/DOMAIN-RULES.md` for new invariants.

## Tests

- `pnpm --filter @schoolos/core test` (pure, runs anywhere).
- Web non-DB tests (PDF render, crypto, cron-route) run anywhere; DB service tests use `mongodb-memory-server` and need a downloaded Mongo binary, so they run in CI only when the sandbox has no network.
- `apps/web/tests/server-only-stub.ts` lets services import `server-only` under vitest.
