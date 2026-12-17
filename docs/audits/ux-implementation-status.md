# SchoolOS UX implementation audit

Audit date: 2026-12-16  
Branch reviewed: `main` at `dc4b6513c20f46c6b39dfe2ae46750df56f7af47`  
Scope: compare the UX redesign and the follow-up working plan in `docs/UX-REDESIGN.md` with the current repository implementation.

## Executive result

**The plan is not fully implemented.** Some foundations exist and a recent shell fix resolved two real defects, but the main requested outcomes remain open: the anchored spotlight tour, the staff Task Center, complete translations of dashboard/shell/pages, full light-mode correction, and measured performance work.

This is a repository source audit, not a signed-in browser acceptance test. No claim is made that the live application has been tested at all viewport sizes or with real user roles. Items requiring browser, production data, or real users are marked **Needs verification**, not Done.

## Status legend

- **Done (source-level):** implementation is present and the source evidence supports the requirement. Runtime acceptance may still be outstanding.
- **Partial:** a foundation exists, but one or more important requirements are missing.
- **Open:** no implementation was found for the requested outcome.
- **Needs verification:** source inspection is insufficient; a browser, deployment, service, or user test is required.

## Findings by workstream

| Workstream | Status | Finding and required action |
|---|---|---|
| UX-1 navigation foundation | Partial | Shared role-filtered area definitions and desktop/mobile navigation exist. The shell audit found missing/undecided destinations: reports, hostel stub, grading stub and setup route. Complete route/role mapping, verify every link and permission, and test responsive behavior. |
| Sidebar visual defects | Partial | PR #113 fixed the transparent sticky header caused by Tailwind opacity modifiers on CSS variables and removed letter-spacing that damaged Bangla/Arabic joining. The audit checklist remains unchecked and there is no signed-in browser evidence. Verify 360px, 768px, 1280px, zoom, long labels, keyboard, mobile safe areas, RTL and role variants. |
| Sidebar navigation correctness | Partial | Active matching, role filtering and shared group definitions are present. Confirm whether every route should be in navigation, whether stubs should be hidden, and whether mobile institution access and active nested routes are understandable. |
| UX-2 dashboard hierarchy | Partial | Dashboard now puts attention items and quick actions before setup progress and calm KPIs. However it still contains several sections and hard-coded English copy, and there is no task summary or staff My Tasks area. Validate with actual administrators and staff; reduce duplicate/low-value content after observation. |
| UX-3 six-phase setup | Partial | `/admin/setup` groups progress into six phases and progress is based on saved records. It is a phase/checklist hub, not yet evidence of a fully guided, short, save/resume sequence with contextual explanations and tested prerequisites. Several labels are hard-coded English. Verify each phase and optional-step behavior. |
| UX-4 settings decomposition | Partial / mostly present | Settings hub and category routes exist, so the old single-page settings structure has been decomposed. However category content still contains many hard-coded English labels and forms, and personal account preferences are not clearly separated as a complete destination. Audit all categories, permissions, deep links and translation coverage. |
| UX-5 usability/accessibility testing | Open | No research evidence or task-observation report was found. Test owners, administrators, teachers and guardians; record task success, completion time, errors, backtracking and help requests. |
| Product tour: target spotlight | Open | `tour.tsx` still renders a fixed bottom/right panel. It highlights a matching navigation group or tab using `data-tour`; it does not dim the page, cut a spotlight around the actual target, measure/scroll/reposition around it, or anchor the explanation above the target. Replace the current mechanism with a target-aware overlay and anchored popover. |
| Product tour: content and controls | Partial | Role-specific text, progress persistence, replay, skip and Escape handling exist. However the tour stops mostly target navigation areas rather than the real controls/content being taught. Pause only closes the panel; verify resume behavior and focus restoration. Test absent targets and role-hidden destinations. |
| Task Center for founders/admins | Open | No task model, Task Center route, task actions, task notifications or staff availability workflow was found. Build the data model and server permissions before the UI. |
| Staff task acceptance | Open | No explicit offer/accept/decline lifecycle exists in the application. Implement atomic acceptance, invitation history separate from accepted assignee, decline/expiry return to Unassigned, conflict handling and audit history. |
| Staff availability | Open | No declared availability model or interface was found. Do not infer availability from online status; provide an explicit unset state. |
| UX-8 full navigation audit | Partial | A source-level shell audit exists in `docs/audits/shell-audit.md`, but its responsive checklist is unchecked and it explicitly says browser testing was not performed. Complete route/role and breakpoint tests. |
| UX-9 localization | Partial, high priority | The i18n package has English, Bangla and Arabic dictionaries with matching key counts (136 each) and no key-set gaps between those dictionaries. That is useful, but it does **not** mean the app is translated: dashboard, KPI descriptions, quick actions, setup, settings and shell still contain hard-coded English. The tour's `tourText` silently falls back to English when a stop translation is missing. Add route-level translation coverage and automated missing-key checks, then translate every visible string. |
| UX-10 light mode | Partial / needs browser verification | The root still declares `color-scheme: light dark`, while forced theme is represented by `data-theme`. This can leave native controls using system colors even when the app is forced to light/dark. The shell audit also identifies muted text on secondary surfaces at about 4.2:1, below the 4.5:1 normal-text target. Bind color-scheme to the selected theme and test every control/state in a browser. |
| UX-11 links and buttons | Partial | Shared button variants exist, but one-off link-as-button classes remain (for example the tour completion action and header link styles). Audit semantics, focus/hover/disabled/loading states, accessible names, minimum target sizes and duplicate-submit behavior across the app. |
| UX-12 dashboard localization/task summaries | Open / partial | No task summaries exist, and dashboard labels/hints remain English literals. Localize all titles, KPI labels/values/hints, actions, setup copy and empty states; then add role-aware task summaries. |
| PERF-1 performance baseline | Open | No reproducible performance baseline or route/query measurements were found in the reviewed UX artifacts. Record cold/warm route timings, Web Vitals, JS transfer/hydration, database query counts and durations on a representative device/network. |
| PERF-2 performance optimization | Needs verification / not evidenced | Dashboard work is explicitly dynamic and executes setup progress plus KPI queries. Setup progress itself runs eight count queries in parallel; KPI queries are also parallel internally, but the dashboard awaits setup progress before starting KPI work. This is a candidate for measurement and possibly parallelization, not proof of the reported slowness. Do not add broad caching without tenant-safe freshness rules. |
| End-to-end validation | Open | No evidence was found for the full role × viewport × theme × locale × RTL matrix, keyboard/screen-reader checks, tenant isolation or task concurrency tests. |

## Confirmed source-level observations

### Tour

- The panel uses fixed viewport positioning: bottom on mobile and bottom-right on desktop.
- `useHighlight` selects elements by `[data-tour="<stop id>"]` and only adds a ring attribute.
- It does not create a backdrop/spotlight or position the explanatory panel relative to the target.
- Therefore the user's central tour requirement is **not done**.

### Dashboard and localization

- `dashboard/page.tsx` contains English literals such as “Your school at a glance”, “Needs attention”, “Do next”, “Getting started”, “Set up your institution”, “Continue setup”, “See all steps” and “Running smoothly”.
- `server/dashboard.ts` contains English KPI labels and hints such as “New applications”, “Attendance today”, “Overdue invoices”, “Sheets to approve” and “SMS to check”.
- `lib/home.ts` contains English quick-action labels.
- `packages/i18n/src/index.js` has matching key sets for en/bn/ar, but these hard-coded strings bypass that dictionary. Key parity alone is not a localization acceptance test.

### Theme

- `tokens.css` declares `color-scheme: light dark` at the root.
- The layout sets `data-theme` from the user's theme cookie, but the forced theme does not currently set the matching CSS `color-scheme` value.
- A source-level contrast concern is already recorded in the shell audit; confirm the exact rendered colors with automated contrast checks and browser testing.

### Dashboard query sequence

- The dashboard awaits setup progress and then awaits KPIs sequentially.
- Setup progress issues eight count queries concurrently.
- KPI queries are also collected with `Promise.all`.
- Parallelizing independent dashboard reads may reduce latency, but only a measured baseline can show whether this is the dominant bottleneck. Authentication, database connection, staff-profile lookup and individual KPI query costs must also be measured.

## Priority backlog

### P0 — Fix before calling the UX work complete

1. Replace the fixed-corner tour with a real anchored spotlight/popover: scroll target into view, spotlight the actual target, position the explanation directly above/adjacent, recalculate on scroll/resize/zoom, handle missing targets and mobile overflow.
2. Build the Task Center lifecycle and authorization model: Unassigned → Awaiting acceptance → Accepted → In progress → Completed; decline/withdraw/expire returns to Unassigned. Use atomic acceptance and audit every transition.
3. Remove hard-coded English from the dashboard, shell and KPI/quick-action data; add translation coverage tests and verify Bangla/Arabic/RTL in the browser.
4. Correct forced light/dark `color-scheme` behavior and resolve contrast failures for normal text and controls.
5. Complete the sidebar browser audit and fix missing, stub or misleading route destinations.

### P1 — Complete the product experience

6. Add founder/admin Task Center and staff My Tasks interfaces, staff list, declared availability and acceptance/decline notifications.
7. Finish dashboard hierarchy and add role-aware task summaries without duplicating existing setup and KPI content.
8. Complete settings and setup localization, account-preference separation and deep-link review.
9. Standardize link/button variants and accessible states across all routes.

### P2 — Prove quality and speed

10. Record performance baseline and optimize only measured bottlenecks.
11. Run the role, viewport, theme, language, RTL, keyboard and screen-reader matrix.
12. Conduct usability sessions with representative school users and record observed task outcomes.

## Acceptance evidence still required

- [ ] Signed-in browser screenshots for desktop, tablet and 360px mobile.
- [ ] Owner, administrator, teacher, finance staff and guardian route/permission checks.
- [ ] Forced light, forced dark and system theme checks, including native form controls.
- [ ] English, Bangla, Arabic and RTL checks on dashboard, shell, settings, setup and tour.
- [ ] Tour target-positioning tests on scroll, resize, zoom and missing/hidden targets.
- [ ] Task lifecycle tests including two simultaneous accept attempts, decline, expiry, reassignment, unauthorized access and cross-tenant IDs.
- [ ] Accessibility checks: keyboard-only, focus management, screen reader, reduced motion and 200% zoom.
- [ ] Before/after performance report with environment, Web Vitals, route timings and database query timings.
- [ ] Usability observations and task-completion measurements.

## Audit limitations

This review used repository source and documentation. It did not have authenticated access to the deployed SchoolOS UI, production database, Clerk users, real SMS provider, or representative end-user sessions. A source-level “present” status must not be interpreted as production acceptance. No code behavior was changed by this audit report.


---

## Superseding source review — 2026-12-17

The original audit above reviewed an earlier main commit and is stale for several workstreams. The current main branch was rechecked at 57101f54783ac7e455ac01cc12345ed3c5eb8238. This addendum supersedes earlier status claims where they conflict.

| Workstream | Updated status | Current finding |
|---|---|---|
| Anchored spotlight tour | Implemented in source; browser verification open | tour.tsx measures a target, scrolls it into view, dims the page with a spotlight and uses placePopover to prefer above, then below or beside. Current targets are mainly sidebar groups/mobile tabs, not detailed in-page controls. Test mobile, RTL, zoom, hidden targets, focus restoration and clipping. |
| Task Center | Implemented in source; browser/notification verification open | /admin/tasks, server/tasks.ts, task model, permissions and tests exist. Leadership creates/manages tasks; staff see offers and My Tasks. Staff availability is not collected. Notifications beyond the Home tile are not implemented per PROGRESS.md. |
| Shell and dashboard translations | Implemented first slice; broader localization partial | Shell/dashboard use i18n and parity tests; settings, setup and other admin routes remain untranslated in places. Native review and signed-in browser tests remain open. |
| Light mode | Source fix recorded; browser verification open | PROGRESS.md says color-scheme follows selected theme and muted text contrast is 5.2:1. Verify real controls, forced/system theme and all states in browser. Earlier root-token finding is superseded. |
| Dashboard query ordering | Source optimization recorded; baseline open | Setup and KPI reads now run together. No reproducible before/after performance baseline was found, so overall speed is not proven. |
| Sidebar | Source fixes present; full browser audit open | Header transparency and letter-spacing fixes are recorded. Route/role/breakpoint and RTL browser checks remain outstanding. |
| Role preview | Not found | No role-preview implementation found. Add safe read-only presentation mode, never impersonation or permission elevation. |
| Task notifications/availability | Partial | Core task workflow exists; delivery notifications and declared staff availability remain open. |
| Classroom/room setup | Not found | No physical room inventory/readiness workflow found. |
| Exam seating plan | Not found | Existing admit-card PDFs and exam routines do not allocate candidates to physical seats or rooms. |
| Admit cards | Existing foundation | PDF route generates cards from active students in sections with exam papers. Enhance with exam start times and approved venue/seat details; locale/visual review remains. Do not duplicate. |
| Academic-year rollover | Partial foundations | Academic years, enrollment and results exist; reviewed promotion/retention/transfer/graduation workflow not found in reviewed paths. |
| Performance | Not verified | Dashboard query-order improvement is recorded, but no reproducible Web Vitals, route timing or DB query baseline is documented. |

### Corrected priority backlog

**P0 — Trust and current UX**
1. Complete pilot release gate before real child data.
2. Browser-test sidebar, light/dark, Bangla/Arabic/RTL, dashboard and anchored tour.
3. Finish localization of settings, setup and remaining admin routes.
4. Verify Task Center acceptance/decline/reassignment; decide notification delivery and staff-declared availability.
5. Record performance baseline before claiming the application is fast.

**P1 — Role clarity and classroom operations**
6. Build safe lower-role preview with explicit hierarchy, read-only state, no impersonation and tests proving server authorization uses the real actor.
7. Build room inventory and classroom readiness checklist.
8. Connect physical rooms to sections and timetable with capacity/conflict validation.

**P2 — Exam operations and academic continuity**
9. Add exam session start/end time, venue/room and approval version.
10. Build seat-plan allocation, invigilator scheduling, accommodations and printable room plans.
11. Enhance existing admit-card generator from approved session and seat-plan data.
12. Implement human-reviewed academic-year promotion and rollover.

### Audit boundary

This remains a source/documentation review. It does not prove production deployment, actual role behavior in a browser, notification delivery, user comprehension or performance. Every implemented label remains source-level until acceptance evidence is recorded.
