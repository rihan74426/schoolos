# SchoolOS: objectives and plan

Single source for WHY and WHAT. Status lives in `docs/PROGRESS.md`; mechanics in `docs/MAP.md`. Update this file when scope or decisions change.

## Objective

A Bangladesh-first, multi-tenant school and madrasa management SaaS. First release is a **pilot-ready MVP**: one school can onboard, enroll students, take attendance, run exams and fees, and notify guardians, with **zero cross-school data leaks**. Mobile-first PWA; Bangla, English and Arabic (RTL).

Go-to-market, the network plan and persuasion rules: `docs/GO-TO-MARKET.md`.

## Users

- **Owner / principal / admin**: set up the institution, rules and money; approve and publish.
- **Academic coordinator**: timetable, syllabus, exams, admissions entry.
- **Teacher**: attendance, marks, hifz records, only for sections they are assigned to.
- **Accounts**: fees and payments.
- **Guardian**: read-only portal for their own children, own SMS consent.

## Product principles

1. Every institution's rules are DATA it confirms (grading, attendance, fees, hifz units). No hardcoded thresholds or religious rulings.
2. Official outputs are never silent: published results, payments and attendance change only through audited corrections.
3. Child data is minimal, scoped, least-privilege, audited. Demo data is synthetic. Legal review (PDPA) comes before real children's data.
4. Each school brings its own SMS provider; guardians opt in; nothing is sent inline.
5. AI (later) drafts, extracts, explains. A person approves. The maths is code; the language is the model. No student names go to a provider.
6. Short, fix-in-place engineering: small tested changes that fit the current stack.

## Scope

**In first release**: onboarding and roles, structure (years, classes, sections, assignments), students/guardians/enrollment/CSV import, attendance, fees, exams/results/report cards, notices and SMS, timetable, syllabus/books, hifz tracker, admissions-lite, guardian portal, printable PDFs.

**Built but off until the pilot gate**: public admissions form (policy switch + `PUBLIC_FORM_SECRET`, after the PDPA review) and private file storage (no UI yet, unverified against a real bucket).

**Out of first release**: hostel, ranking, mobile app (`apps/mobile` frozen), WhatsApp, per-school SMS templates, timetable solver and substitutions.

**AI: skeleton, fake provider only.** Syllabus drafts and paper question remake exist behind human approval and a monthly request guard; no real provider is chosen, production returns no provider unless `ALLOW_FAKE_AI=true`, and no student data goes to a provider. A real provider is a later decision.

## Stack decisions

pnpm 9 + Turborepo; Next.js 16 App Router, React 19; Clerk v7 auth (`proxy.ts` middleware, webhook sync); MongoDB + Mongoose 8 with `tenantPlugin`; zod; Tailwind 3.4 + shadcn-style `components/ui` (preflight ON, legacy CSS removed); pdfkit for PDFs; GitHub Actions as scheduler (no worker). The blueprint docx still says PostgreSQL/Prisma; the decision is MongoDB/Mongoose.

## Plan (order)

1. **Now**: merge the branch stack (see PROGRESS), get CI green (DB tests have not run beyond the first branches).
2. **Pilot gate (blocks any real child data)**: browser pass at 360px, dark mode and print; real sms.net.bd test; backup restore test; PDPA legal review; set `BOOTSTRAP_EMAIL` in production.
3. ~~Legacy CSS cleanup~~ done (`chore/legacy-css`); preflight is on but still needs the browser check (light and dark, 360px, print).
4. **Done (no AI)**: routine PDFs, logo, question bank + paper composer + templates, exports (arrears, students, attendance, fee collection), private file storage. Public admission form built, off until the PDPA review. **Next: Pilot Release 0.1, no new modules.** Preview deploy on a Mongo replica set (all PDF routes, Bangla/Arabic), real sms.net.bd and S3 tests, backup restore, 360px/dark/print pass, PDPA review, one school on synthetic data. **After the pilot**: queue/health dashboard, file lifecycle, SMS `UNKNOWN` state, then OCR/AI (the cash book and day close are already built: #213, #219, #220), hostel and Campus scope.
5. **After the pilot gate: real AI provider and wider AI features** (skeleton already built, design below).
6. **Later**: hostel, ranking, leader design studio (`docs/later-design-studio.md`), more messaging providers (`docs/messaging-providers.md`), portable profiles (`docs/later-portable-profiles.md`).

## AI engine design (skeleton built, fake provider only)

Pipeline, same pattern as the SMS queue: action (permission) → AI service → scoped source load (no student names) → provider adapter → zod-validate output → deterministic checks → `AiDraft` (DRAFT, sources, model, cost) → human edit/approve → the normal service publishes → `AuditEvent`. Models (tenant-scoped): `AiJob`, `AiDraft`, `AiUsage`. Permissions `ai:use` and `ai:approve` separate; teachers draft inside their assignments only. Per-school monthly budget enforced with an atomic guarded `$inc`. Provider keys: a platform default plus school-supplied keys, encrypted like `MessagingChannel`. First feature: wording of weekly syllabus topics on top of `planSyllabus`. Other wedges: routine builder (solver is code), OCR import (validate with side-by-side view), question composer.

## Open questions

- Staff who is also a parent cannot use a guardian link (one membership per school). Recommendation: accept and document for the pilot.
- Bangla wording on SMS templates and PDF labels needs review by a school.
- Hostel tracker is in the wedge list but out of first release (core has pure room rules, no model): decide before building.
- Boys/girls branches: permissions are not branch-scoped. Sections model it for the pilot; real branch scope (unused `Campus`) is needed before a second branch shares one school.
- Not built from the blueprint: Google Meet tab, library. Not built from the wedge list: OCR import, routine solver, a real AI provider.
- Whether schools need Bangla digits on printed documents.


## Product lifecycle direction

SchoolOS should be organized around the institution's operating lifecycle rather than disconnected modules:

Institution and policies → academic structure → rooms/resources → staff and responsibilities → admissions/enrollment → daily operations → exams and seating → results/promotion → next academic year.

The differentiator is workflow continuity: verified records are reused across attendance, fees, exams, admit cards, guardian communication and rollover. Role-specific dashboards surface the next action, blocked work and its owner. School-specific rules remain configurable and official actions remain auditable.

### New planned capabilities

- **Role preview:** higher-ranking users inspect lower-role dashboards and workspaces in a clearly labelled, read-only preview. This is not impersonation and never changes server authorization or reveals an individual staff member's private records.
- **Rooms and classroom readiness:** institution-scoped room inventory, safe capacity, facilities/readiness checklist, section linkage and timetable conflict checks. A class/section is an academic group; a room is a physical resource.
- **Exam seating plan:** room layouts/capacities, candidate-to-seat assignment per exam session, invigilator allocation, accommodations, conflict detection, printable room charts and versioned approvals.
- **Admit-card enhancement:** the existing PDF generator should consume approved exam sessions and, when available, room/seat allocations. Add start time, venue, seat, unique identifier and controlled reissue. Do not create a second generator.
- **Academic-year rollover:** human-reviewed promotion, retention, transfer and graduation, then next-year section/teacher/room/timetable setup.

These are planned extensions, not current release claims. See the detailed phased design and acceptance criteria in docs/UX-REDESIGN.md.

### Scope guard

Keep the existing pilot gate ahead of new production modules. Do not add multi-campus authorization, a full facilities/maintenance suite, automatic student promotion, opaque automatic seating, or a general-purpose Word clone as shortcuts. Deliver the smallest workflow that removes repeated data entry, prevents conflicts and makes ownership clear.
