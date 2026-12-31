# Pilot Release 0.1 checklist

One release goal: a single school runs a full cycle (admission, attendance, fees, exams, results, guardian SMS) on synthetic data without lost records, duplicate payments, missed notifications or cross-school exposure. No new modules until this is done. Real child data only after the PDPA review.

**Levels** (a row only moves up when evidence exists; put the link or date in Evidence):
- L1 implemented and merged
- L2 CI-tested (real Mongo, mocked S3 and SMS)
- L3 preview-tested (deployed preview, real services)
- L4 production-verified (pilot school, real use)

Owner: **AI** = Claude can do it in the repo; **You** = needs your accounts, browser, legal or a real school.

## A. Gates (all must be done before real child data)

| # | Item | Owner | Level now | Evidence |
|---|---|---|---|---|
| A1 | `main` CI green, required check, branch protection on | You | L2 | |
| A2 | Merged remote branches deleted | You | | |
| A3 | Preview deploy on an Atlas replica set; `/api/health` returns 200 with `transactions: true` | You | | |
| A4 | `BOOTSTRAP_EMAIL` set in production (unset = nobody can onboard) | You | | |
| A5 | PDPA legal review done | You | | |
| A6 | Backup restored into a separate environment, record counts compared | You | | |
| A7 | Host body-size limit set (uploads 5 MB) and trusted-proxy header handling confirmed | You | | |
| A8 | The BulkSMSBD API key that was pasted into a chat is rotated at the provider (it is in no code, test or doc, but treat it as exposed) | You | | |
| A9 | Stray Cloudflare "Workers Builds: schoolos" integration disconnected (deploy is Vercel; the check fails on every commit and hides real failures) | You | | |
| A10 | Production env set in Vercel (names only; values never in the repo): `MONGODB_URI`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `NEXT_PUBLIC_APP_URL`, `MESSAGING_ENCRYPTION_KEY` (32 random bytes, base64), `CRON_SECRET` (same value in the GitHub Actions secrets), `BOOTSTRAP_EMAIL`, `STORAGE_*`. Leave `ALLOW_FAKE_SMS`, `ALLOW_FAKE_AI`, `PUBLIC_FORM_SECRET` unset | You | | |

## B. Real-service checks (preview environment)

| # | Item | Owner | Level now | Evidence |
|---|---|---|---|---|
| B1 | sms.net.bd: send, status poll and balance on a real number; Bangla text is one Unicode message of 70 chars per segment | You | L2 (mock) | |
| B2 | S3 bucket: upload, download link, delete; object key is `<institutionId>/<random>` | You | L2 (mock) | |
| B3 | Every PDF route opens: routines, marksheet, admit card, notice, paper (en, bn, ar, oral), receipt, report card, each with logo top, watermark, both, none | You | L2 (render tests) | |
| B4 | Bangla and Arabic PDFs by eye: no cut text, conjuncts intact, RTL correct | You | | |
| B5 | Browser pass at 360px, dark mode and print: `/admin/*`, `/guardian`, `/join`, report card, receipt | You | | |
| B6 | Cron workflows run on schedule with `CRON_SECRET` (notifications, fee reminders) | You | L2 | |
| B7 | `PUBLIC_FORM_SECRET` stays unset (public form off) until A5 | You | | |
| B8 | Signed-in pass of screens added since B5, at 360px, dark mode and RTL: paper editor (question cards, Cards/Text toggle, saved/unsaved state, preview with unsaved edits), `/admin/calendar`, `/admin/finance/fees/cash-book` (close, reopen, by receiver), attendance closed-day hint | You | | |
| B9 | Native Bangla and Arabic review of the UI text and the `msg_*` action messages (all machine-written; wrong wording on money, attendance or consent screens matters most) | You | | |
| B10 | Switch the app to Bangla and Arabic and trigger a server refusal (for example a teacher opening a fee action, a bad date in a form): the message shows in that language, not English | You | | |

## C. Pilot workflow (synthetic data, one school)

| # | Step | Roles to try | Level now | Evidence |
|---|---|---|---|---|
| C1 | Onboard: school profile, policy, grading scheme, logo | Owner | L2 | |
| C2 | Invite staff; each completes the staff profile | Owner, Admin | L2 | `invitations.test.ts` |
| C3 | Admit and enrol students with guardians; SMS consent recorded | Admin | L2 | `admissions.test.ts`, `transactions.test.ts` (rollback) |
| C4 | Take attendance; correct one with a reason; absence SMS only to consenting guardians | Teacher | L2 | `lifecycle.test.ts`, `attendance-report.test.ts`, `notifications.test.ts` |
| C5 | Create invoices, take a payment, print a receipt; late-fee rule follows policy | Accounts | L2 | `fees.test.ts`, `lifecycle.test.ts`, `invoices.test.ts` |
| C6 | Fee reminder SMS queued and sent once | Accounts | L2 | `fee-reminders.test.ts` |
| C7 | Create exam, enter marks, approve, publish results, print marksheet | Teacher, Principal | L2 | `exams.test.ts`; full chain `lifecycle-results.test.ts` (PR #158) |
| C8 | Compose, review, approve and print a question paper | Teacher, Principal | L2 | `papers.test.ts`, `pdf-paper.test.ts` |
| C9 | Guardian signs in and sees only their own child | Guardian | L2 | `guardian.test.ts`; full chain `lifecycle-guardian.test.ts` (PR #159) |
| C10 | Audit log shows each sensitive change above with before and after | Admin | L2 | audit asserts inside each service test |
| C11 | Add a school holiday; the hifz Manzil slice skips it; attendance page shows the closed-day hint but still allows attendance | Admin, Teacher | L2 | `holidays.test.ts`, `holidays.test.js` (core) |
| C12 | Take cash, card-less methods and a reversal on one day; the cash book groups by method and receiver; close the day; a new payment dated that day is refused; a leader reopens with a reason | Accounts, Admin | L2 | `cash-book.test.ts`, `cash-close.test.ts` |

## D. Negative checks (try to break it)

- A school-A user opens a school-B student, invoice, paper or file by id: not found.
- A teacher edits another teacher's marks or a class they do not teach: refused.
- A guardian opens another child or another school's result: not found.
- A coordinator runs a principal-only action: refused.
- The same payment submitted twice at once: one payment.
- A paper edited in the database after approval will not print.
- A teacher or accounts user adds or removes a school holiday: refused. Accounts reopens a closed cash day: refused.
- A payment or reversal is tried on a closed cash day: refused with the closed-day message.
- Two people close the same cash day at once: one close, one audit row.

## D2. Measured at pilot size

CI test `perf-baseline.test.ts` (PR #160): 600 students, 24 sections, 3,600 invoices. Every hot read took under 20 ms and 16 or fewer database calls; all hot filters use an index. Re-run before a school with 10x the data.

## E. Known limits (accepted for the pilot)

- A cash payment written in the instant a day is being closed is not blocked; the cash book shows a "figures changed" warning instead.
- Server action messages not yet translated (single-use messages that embed names or values) show in English.
- Holidays only move the hifz Manzil rotation and the attendance hint; attendance reports and fee dates ignore them.
- SMS is at-least-once. A worker that dies after the provider accepts can send twice after the 5-minute recovery.
- Private files have no UI, no malware scan, no quota and no orphan sweep. Do not open uploads to guardians or the public.
- The public admission form has no CAPTCHA (staff get an in-app note per new application), and trusts `x-forwarded-for`.
- Fee reminders restart from the first invoice after an incomplete run (safe, the writes are idempotent).
- Cron school rotation follows the clock, not saved progress.

## F. After the pilot (not before)

Queue and system-health dashboard, file lifecycle and sweep, SMS `UNKNOWN` state (needs a provider id or idempotency key), holidays in fee due dates (policy decision needed: stop late-fee accrual on closed days, or move the due date to the next open day), guardian document access, then OCR and AI, hostel and Campus scope. Mobile app stays frozen.

## Rule for "Done"

A feature is Done in `PROGRESS.md` only when its tests pass in CI, this checklist row (if any) has evidence, and any deployment setting it needs is listed in `.env.example`.
