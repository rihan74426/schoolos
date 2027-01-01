# Pilot plan (from the 2027-01-01 reviews)

Two outside reviews (public pages, then a read-only Founder session) agree: the feature set is broad, the evidence is thin. Rule: **no new large module until the pilot gate closes.** Each item below is one small PR unless marked *owner*.

Evidence levels used in PROGRESS.md: Implemented, CI verified, Preview verified, Production verified, Deferred, Known limitation.

## Findings checked against the code (2027-01-01)

| Claim | Verdict |
|---|---|
| Docs out of date | True: PROGRESS header said 27 Dec and "proposed"; PROJECT listed the cash book as post-pilot; MAP said i18n is nav labels only; UX-REDESIGN described the old long settings page. Fixed in this PR. |
| Vercel status failed on main | True (deploy failed; logs need the owner's Vercel login). Production may not run latest main. *Owner.* |
| Sign-in says "MadrashaOS" and shows Development mode | Consistent with Clerk dev keys/app name, not code (`<SignIn />` is default). *Owner.* |
| Pilot CTA goes to /sign-in | True unless `NEXT_PUBLIC_CONTACT_EMAIL` is set (then mailto). Setting it is the quick fix; a /pilot page is the proper one. |
| Dashboard "Do next" is a fixed list | True: `quickActions()` takes the first four permitted shortcuts. |
| Settings category loads everything | True: `settings-category.tsx` loads structure, policy, schemes, subjects, staff names and invites for every category. |
| No role switcher | Role preview with synthetic data exists (PROGRESS); discoverability is the issue, and only Founder/Owner should see it. |
| Cash-close race | Known limitation, documented. Fixable (see S2-6). |

## Stage 0: production trust (owner, blocks everything; I cannot do these)

1. Vercel: read the failed deploy log (`npx vercel inspect dpl_3n4V6HZ1xsHMP1EWVcnvapykb3J5 --logs`), fix, confirm the deployed SHA equals main.
2. Clerk: production instance + production keys in Vercel, application name "SchoolOS", production webhook secret, domains and redirects. Do not hide the badge with CSS.
3. Rotate the exposed BulkSMSBD key (A8). Disconnect Cloudflare Workers Builds (A9). Set the production env names (A10), including `NEXT_PUBLIC_CONTACT_EMAIL`.
4. Branch protection on `main` requiring the `validate` check.
5. Keep the public admission form OFF until the PDPA review (no CAPTCHA, relies on forwarded IP).

## Stage 1: docs as a status dashboard (this PR)

Refresh the four stale docs; tag capabilities by evidence level in PROGRESS.md as each is verified. Acceptance: a newcomer can tell what is CI-only, what is production-verified, and what is deferred.

## Stage 2: small, high-value code (me, in this order)

| # | Task | Why | Acceptance |
|---|---|---|---|
| S2-1 | **Trust footer + pages**: contact, privacy, terms, data protection and guardian consent, each marked "draft, pending legal review"; /pilot page (what the pilot is, contact, no form) | Public trust; CTA has a real destination | Footer on landing and auth pages in en/bn/ar; literals guards pass |
| S2-2 | **Settings loads per category**: each category fetches only its own data | Fewer DB reads, simpler code | Test that a category page does not call unrelated services; typecheck/lint |
| S2-3 | **Priority dashboard ("Needs your action")**: counts per role, sorted by urgency: sections with no attendance today (names, link), applications waiting, papers/marks awaiting approval, overdue tasks, overdue fees, with age and owner; shortcuts only fill the rest | Reviewers' top UX point | Role-filtered, school-scoped, one aggregate query per item, tests for isolation and role denial |
| S2-4 | **Task ownership clarity**: assignee, status and "waiting for acceptance since N days" shown in lists and dashboard | Reviewer finding | Visible on list and detail; tests |
| S2-5 | **Student profile sections**: group actions (overview, guardians and SMS, attendance, fees, exams, documents) so common tasks come first | Cognitive load, accidental actions | Same permissions and actions; no logic change |
| S2-6 | **Close the cash-day race**: payment insert and the day-close snapshot compare a per-day version in one guarded write | Only open correctness gap in money | Concurrency test: payment racing a close never leaves a closed day with changed figures |
| S2-7 | **Workflow tours** (synthetic data, role-specific, skippable): attendance first, then record a payment, create a paper, enter marks | Tour teaches work, not menus | Tour keys in en/bn/ar; `tour-text` test |
| S2-8 | **Feedback audit**: every save/fail path shows pending, success and what happens next; fix the pages that do not | Reliability feel | Checklist in PROGRESS with each screen ticked |

## Stage 3: evidence (needs signed-in sessions; unblocks the role-by-role audit)

1. **Synthetic school seed** (idempotent, tagged synthetic, never real child data): ~300 students, 12 sections, fees, attendance history, an exam with marks, papers. Gives realistic volume and a fair test of empty-vs-full screens. I build it; you run it on a preview/dev database only.
2. **Role test accounts** in Clerk (owner, principal, coordinator, teacher, accounts, guardian) linked to the synthetic school; reviewers use these, never real users.
3. **Performance pass at that volume**: dashboard, attendance, student list, fee reports (budget: no page over ~1 s server time; record numbers).
4. **QA script per role** (I write it as a checklist in `docs/QA-SCRIPT.md`): 360px, dark, RTL Arabic, print, Bangla/Arabic PDFs, permission refusals in all languages. You or a reviewer tick it on a real Android phone.
5. Real services: sms.net.bd send + delivery + balance, S3 upload/download/delete, scheduled reminders, backup restore (*owner*).
6. Native Bangla and Arabic review of money, consent, attendance, exam and result wording (*owner/reviewer*). I export the strings for review in one sheet.

## Stage 4: one-school synthetic pilot

Run the 12 steps: setup and invites, admission and guardian link, attendance and correction, invoices/payments/receipts, reminders, exam setup and seating, paper create/approve, marks and publish, admit card and serial check, guardian access, audit verification, cross-school negative and concurrency tests. Exit: no lost records, no unauthorised access, PDPA review done, then (and only then) real child data.

## Postponed (until after the pilot gate)

OCR from photos, real AI generation, hostel, multi-campus staff scope, WhatsApp, file-management UI and malware scan, a general document designer, native mobile app (frozen), broad offline mode (needs device-trust and data-expiry design first). Question Studio extras (formula entry, question bank workflows) wait for a real-phone test.

## Recommended order

Stage 0 (you, now) in parallel with Stage 1 then S2-1, S2-2, S2-3, S2-6, S2-4, S2-5, S2-7, S2-8; Stage 3.1 seed as soon as S2-3 lands; then Stage 3 QA and Stage 4.
