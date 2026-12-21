# SchoolOS: rules for AI assistants

Bangladesh-first, multi-tenant school/madrasa SaaS. Pilot goal: one school onboards, enrolls, takes attendance, notifies guardians, with **zero cross-school data leaks**. The old "Homy household SaaS" brief and the blueprint's PostgreSQL/Prisma are stale; the decision is MongoDB/Mongoose.

## Read first (in this order, stop when you have enough)

1. `docs/MAP.md`: where everything lives, request flow, add-a-feature checklist.
2. `docs/PROGRESS.md`: what is done, unverified, open, branch stack.
3. `docs/DOMAIN-RULES.md`: invariants per domain. Open only the domain you touch.
4. `docs/PROJECT.md`: objectives, scope, plan, AI design. Also `docs/product-principles.md`, `docs/specs/`.

## User and working style

Raihan, Next.js/JavaScript developer. Short answers, low token use, fixes that fit the current setup. Review your own output for errors. Code and commits in normal prose.

## Stack

pnpm 9 + Turborepo. Next.js 16 App Router, React 19, Clerk v7 (Core 3), MongoDB/Mongoose 8, zod, Tailwind 3.4 + shadcn-style `components/ui` (Radix, colours from `app/tokens.css`). Tailwind preflight is ON; `globals.css` and `admin.css` are gone. New UI uses utilities only. Element defaults live in `app/tailwind.css` (`@layer base`); the only named component classes are `table-cards` and `report-card` (in `tailwind.config.mjs`). Add no hand-written CSS classes. `packages/core` and `packages/db` are plain JS (ESM); `apps/web` is TypeScript. `apps/mobile` is frozen: do not extend.

Commands: `pnpm install`; `pnpm --filter @schoolos/core test|typecheck`; `pnpm --filter @schoolos/db test`; `pnpm --filter @schoolos/web test|typecheck|lint`. DB tests need a downloaded MongoDB binary and fail in network-restricted sandboxes (environment limit, not a bug); `next build` needs Google Fonts. Run typecheck + lint + tests before saying "done" and say plainly what could not run.

## Architecture rules

- **Service pattern**: server action (`requirePermission`) → `server/*.ts` service (validate, query, audit) → models. No business logic in components or actions.
- **Return, don't throw, for expected failures**: actions return `{ ok:false, error }`. Never `throw new Response(...)` in actions. Use `AuthError` + `authFailure()` from `server/auth.ts`; `redirect()` in pages and form actions.
- **Permissions**: add keys to `permissionMatrix` (`packages/core/src/permissions`), then `requirePermission("<action>")`. Never inline role lists. Teachers need an active `TeachingAssignment` for the section unless the role has the `*:any-section` permission.
- **Institution rules are data**: grading schemes and `InstitutionPolicy` (attendance, fees, hostel, ranking, calendar, messaging, hifz) are collected at onboarding. Never hardcode thresholds, grade bands, late-fee rules, capacities or hifz units. Presets are templates the founder confirms. Policy edits use optimistic `version` + `AuditEvent` with before/after.
- **Atomic writes with audit**: `withOptionalTransaction` so a change and its audit event commit together (falls back to no session on standalone Mongo).
- Audit sensitive changes (attendance, policy, grading, roles, fees, exams, exports).

## Tenancy and auth (critical)

- Every tenant model uses `tenantPlugin`. **Every** read/update/delete filter includes one `institutionId` (ObjectId or string); operator objects (`$in`, `$ne`) as scope are rejected. `Institution` is the root. `Membership` allows only the narrow Clerk lookup (`clerkUserId` + `active:true`).
- `bulkWrite` bypasses the plugin: always call `tenantBulkWrite(Model, institutionId, ops, opts)` from `@schoolos/db` (it rejects any operation without that one institution); a test fails on a raw `.bulkWrite(`. Always `findOne({ _id, institutionId })`, never `findById` on tenant data. Mongo has no foreign keys: verify every related id (section, student, subject) belongs to the same institution.
- Never trust a client-supplied institution. Resolve memberships from the Clerk identity and validate the HttpOnly `active-school` cookie (`resolveActiveMembership`).
- Validate ids with `mongoose.isObjectIdOrHexString`, never `isValidObjectId`. Never `populate()` on tenant models; fetch with a scoped query and join in code.
- Guardians reach a child only through `ownChild` (own-child gate). Unauthorized or out-of-scope records return not-found.
- **Invites**: single-use 7-day `/join/<token>`; only the SHA-256 hash is stored (never log or audit the raw token); `Invitation` allows lookup by `tokenHash` alone; acceptance claims atomically and never changes an existing member's role; `invitableRoles(role)` limits who invites whom. Invited staff complete a `Staff` profile (`/admin/welcome`) first.
- **First-owner bootstrap**: `/onboarding` works only for a verified primary email in `BOOTSTRAP_EMAIL` (comma list). Required in production (unset = nobody); unset outside production allows anyone.
- Webhook `/api/webhooks/clerk` uses `verifyWebhook` + `CLERK_WEBHOOK_SIGNING_SECRET`. Middleware is `proxy.ts` (Next 16). `auth()` is async in Clerk v7 (Core 3). Never call Clerk endpoints via fetch from the frontend.
- Cron routes (`/api/cron/*`) require `CRON_SECRET` Bearer via `checkCron`.

## Data rules

- Money = integer paisa; parse with `takaToMinor`, never floats. Billing `period` is `YYYY-MM`.
- School days = `YYYY-MM-DD` strings (Asia/Dhaka, `server/dates.ts`); instants = UTC `Date`. Future attendance dates are rejected.
- Validate all input with zod; the client is never trusted.
- Every "only once" rule gets a unique or partial index plus a guarded write (`findOneAndUpdate`/`updateOne` with a status filter). Upsert, never create-then-check.
- Secrets (SMS keys) are AES-256-GCM encrypted (`messaging/crypto.ts`, `MESSAGING_ENCRYPTION_KEY`, institution id as AAD), `select:false`, never returned, logged or audited. `FAKE` SMS adapter is blocked in production.
- Guardian SMS is opt-in (`Guardian.consent`, default false): never send without it. Alerts and notices go through `NotificationJob`, never inline. Bangla SMS is Unicode, 70 chars/segment (`smsSegments`).
- Published results, payments and attendance never change silently: corrections are append-only or reasoned (≥10 chars) with before/after audit. Details per domain in `docs/DOMAIN-RULES.md`.
- PDFs: `server/pdf/kit.ts`; register new PDF routes in `next.config.mjs` so fonts are traced.
- **Branding (every document)**: the school logo (`InstitutionLogo`, `server/logo.ts`) must be usable on EVERY generated document: routine, marksheet, admit card, notice, pad/letterhead, question paper, sheet, certificate, anything new. The editor chooses TOP (header mark), WATERMARK (faint, centred, every page), BOTH or NONE; the school default is `policy.branding.logoPlacement`, a print overrides it with `?logo=top|watermark|both|none`. A new generator must (1) call `resolveLogo(institutionId, param)` in its service, (2) pass the result to `newPdf({ logo })` (watermark is automatic), (3) call `topLogo(doc, x, y, size)` in each header and shift left-aligned text by its return value, (4) accept the `logo` param in its route, and (5) have a render test with the logo. Never read the logo any other way. Logo bytes are never logged or audited (hash only).
- AI is deferred until after the pilot gate. When built: drafts only, human approval, no student names to providers, maths in code and language in the model, on a deterministic base. See `docs/PROJECT.md`.
- Real child data only after the PDPA legal review; demo data is synthetic.

## Conventions

- Fonts: Josefin Sans (Latin), Hind Siliguri (Bengali), Noto Kufi Arabic (Arabic), same in `next/font` (`app/layout.tsx`) and PDFs (`server/pdf/kit.ts` + `next.config.mjs` tracing).
- Mobile-first, logical utilities (`ms-*`, `text-start`) or CSS logical properties so Arabic RTL works. Fonts via `next/font` with literal options (no spreads).
- Prefer editing existing files; small, tested changes. New tenant features need tests for school isolation, role denial, bad ids and the guarded race.
- Keep secrets in local env files; never commit `.env.local` or `*.tsbuildinfo`.

## Session workflow

1. Branch per feature off the current stack head (check `docs/PROGRESS.md` and `git log`); never commit to the base branch.
2. Build per the checklist in `docs/MAP.md`; keep each diff small.
3. Before finishing: typecheck, lint, tests; review your own diff for tenancy and error-handling slips.
4. Update docs in the same branch: `PROGRESS.md` always (done, branch row, gaps, changelog); `MAP.md` if you added a model, route or service; `DOMAIN-RULES.md` for a new invariant; `PROJECT.md` if scope or decisions changed. Edit this file only for rules that apply everywhere.
5. Commit with the attribution trailers, push the new branch, and say what could not be run.
