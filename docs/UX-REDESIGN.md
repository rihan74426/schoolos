# SchoolOS UX Redesign: Calm, Guided, Accessible

Status: proposed product and implementation plan  
Branch: `ux/calm-first-run-and-navigation`

## Product outcome

A first-time school administrator should be able to answer, within a few seconds:

1. Which institution am I working in?
2. What needs my attention today?
3. What is the next useful action?

SchoolOS should feel calm and dependable, not like a control panel full of settings. Reduce the number of visible choices, use familiar language, preserve clear navigation, and reveal advanced configuration only when it is relevant.

This is a UX architecture plan. It does not claim that the proposed interactions have been implemented or usability-tested.

## What the current interface tells us

A source review of the current admin workspace found:

- The desktop sidebar exposes 12 destinations at once.
- The mobile navigation shows four primary destinations and moves the rest into a "More" sheet.
- The dashboard combines KPI cards, institution setup progress, a setup checklist, and a separate core-modules grid.
- (Historical; now a settings hub with category routes under `/admin/settings/[category]`.) The Settings page was a long, single route containing academic years, classes, staff invitations, subjects, teaching assignments, branding, public admissions, school rules, and grading schemes.
- Settings uses an in-page anchor strip, but the page still presents many different tasks and long forms in one continuous experience.
- The dashboard's setup checklist already has the beginnings of a guided onboarding model; it should become the main entry point for first-time setup rather than competing with a full module directory.

The issue is not simply color or spacing. It is the amount of information and number of decisions presented at the same time.

## Design principles

### 1. One primary job per screen

Each screen should have one clear title, a short explanation, one primary action, and only the information needed to complete that task. Split unrelated settings into separate focused screens.

### 2. Progressive disclosure

Show common tasks first. Put advanced rules, grading configuration, public-form limits, and less frequently used controls behind clearly named "Advanced settings" or dedicated detail pages. Do not hide critical security or privacy information.

### 3. Recognition over recall

Use plain labels, examples, sensible defaults, inline explanations, and visible current values. Avoid requiring users to remember internal terms, IDs, or configuration dependencies.

### 4. Calm visual hierarchy

- Use a soft neutral canvas and readable surface cards.
- Reserve the brand color for primary actions, active navigation, and meaningful progress.
- Use status colors only for real states such as success, warning, or failure.
- Avoid gradients, shadows, uppercase micro-labels, decorative badges, and competing KPI cards where they do not improve comprehension.
- Keep typography, spacing, controls, and card patterns consistent.
- Prefer generous whitespace without making users scroll through unnecessary decoration.

### 5. Accessible by default

- Semantic headings and landmarks.
- Keyboard navigation and clearly visible focus.
- Minimum 44px interactive targets where practical.
- Explicit labels and helpful error text.
- Do not rely on color or icons alone to convey meaning.
- Respect reduced-motion preferences.
- Support zoom and narrow screens without horizontal page scrolling.
- Maintain sufficient contrast in light and dark themes.
- Test Bangla and Arabic text, including RTL layouts and mixed-direction content.

### 6. Honest system feedback

Every save, upload, SMS send, payment, and offline action must have a clear pending, successful, or failed state. Do not present queued offline work as completed server work.

## Proposed information architecture

Replace the long flat navigation with five understandable work areas:

1. **Home** — today's overview, urgent items, and next actions.
2. **People** — students, guardians, staff, admissions.
3. **Academic** — classes, subjects, attendance, timetable, syllabus, exams, papers, results.
4. **Finance** — fees, collections, balances, financial reports.
5. **Communication** — notices, SMS, message templates and delivery history.

Institution setup and configuration should live in a distinct **Institution** area, accessible from the institution identity/profile menu and from contextual setup prompts. Account preferences (language, theme, password/session) should not be mixed with institution configuration.

Navigation rules:

- Use plain text labels and a consistent icon family; avoid decorative Unicode symbols as the long-term icon system.
- Show active location clearly.
- Keep a small number of primary items visible on mobile; make the rest available through a labelled, accessible navigation sheet.
- Use the same grouping and names on desktop and mobile.
- Do not make the tablet sidebar icon-only unless labels remain discoverable and an explicit expand control exists.
- Keep role-based permissions, but do not make the interface look broken when a role has fewer destinations.

## Proposed first-run experience

### Welcome

A short welcome screen explains that setup can be completed in stages and saved along the way. Show the institution name and the current setup status.

### Guided setup journey

Use six phases with clear progress and a realistic estimate, not an intimidating wall of settings:

1. **Your institution** — name, type, contact details, address, logo.
2. **Academic year** — current year and dates.
3. **Classes and subjects** — grade levels, sections, subjects.
4. **Your team** — invite staff and assign roles.
5. **Students and guardians** — add/import initial records and connect guardians.
6. **Ready for the school day** — attendance setup, fees, communication, review.

Each phase should:
- Have one focused page or short sequence.
- Explain why the information is needed.
- Distinguish required from optional fields.
- Save progress safely and allow the user to return later.
- Show prerequisites only when relevant.
- Offer import where bulk entry is more efficient.
- End with a clear next step.

Progress must be computed from valid saved data, not clicks or optimistic assumptions. Do not block core use because optional setup tasks are incomplete.

### Returning users

The home screen should show one compact setup reminder with the next recommended task. Once the institution is operational, setup progress should no longer dominate the dashboard.

## Proposed home screen

Use this order:

1. **Greeting and institution context** — institution name, current academic year, current role.
2. **Needs attention** — only actionable items with a reason and direct action.
3. **Today's work** — attendance, admissions waiting for review, fee follow-up, upcoming exams or notices, according to role and available data.
4. **Quick actions** — a small set of frequent tasks relevant to the user's role.
5. **Useful summaries** — a few meaningful numbers, not a wall of KPI cards.
6. **Recent activity** — optional, permission-filtered and concise.

Avoid showing empty or irrelevant modules. Provide a helpful empty state with one next action instead.

## Settings redesign

The existing Settings route should become a landing page with a small number of categories:

- **Institution profile** — identity, address, contact, logo and print branding.
- **Academic setup** — academic years, classes, sections, subjects.
- **People and access** — staff, invitations, roles and teaching assignments.
- **School policies** — attendance, fee rules and grading.
- **Admissions** — public admission form and application settings.
- **Account preferences** — language, theme and personal settings; separate from institution settings.

Each category gets its own focused route. Use clear summaries and edit actions. Keep destructive or high-impact actions separated and require confirmation with an explanation.

## Accessibility and attention safeguards

- Avoid more than one visually dominant primary action per view.
- Keep forms short; group fields by user intent, not database schema.
- Use plain language; define specialist terms when unavoidable.
- Show only errors that need action, close to the relevant field.
- Do not clear valid user input after validation errors.
- Use progressive disclosure for advanced controls, but keep important status and security context visible.
- Avoid auto-advancing multi-step forms.
- Avoid timed prompts, unnecessary notifications, and manipulative completion mechanics.
- Offer a consistent help link or contextual explanation without interrupting the task.

## Implementation sequence

### UX-1: Navigation and shell

- Define the five work areas and consistent route grouping.
- Simplify desktop and mobile navigation.
- Replace ad hoc Unicode icons with a consistent accessible icon set.
- Add a clear institution/account menu.
- Ensure role-filtered navigation remains understandable.

### UX-2: Home screen

- Reorder the dashboard around attention and next actions.
- Reduce competing cards and remove redundant module tiles.
- Show role-relevant actions and useful empty states.
- Keep setup reminder compact after onboarding.

### UX-3: Institution setup journey

- Break setup into the six phases.
- Reuse existing setup data and server actions where possible.
- Add step-level validation, save/resume, prerequisite handling and progress evidence.
- Ensure optional steps do not block daily operations.

### UX-4: Settings decomposition

- Split the current large settings route into focused category pages.
- Preserve existing permission checks and server-side validation.
- Keep institution settings separate from personal account preferences.
- Provide a migration path for existing deep links.

### UX-5: Accessibility and usability validation

Test with actual school owners, administrators, teachers and guardians, including users with limited technical confidence.

Tasks to observe:
- Find today's attendance task.
- Add a class and section.
- Invite a teacher.
- Update the school logo.
- Change an attendance rule.
- Send a notice to one class.
- Find a student's guardian details.

Measure task completion, time, errors, backtracking, and requests for help. Do not treat aesthetic preference alone as usability evidence.

## Definition of done

A UX change is complete only when:

- A first-time administrator can identify the next setup action without explanation.
- The main navigation labels are understood by representative users.
- Users can find common tasks without scanning a long settings page.
- Every form has clear labels, validation, save feedback and keyboard access.
- Desktop, 360px mobile, light mode, dark mode, Bangla, Arabic and RTL layouts are checked.
- Existing permission boundaries and tenant isolation remain unchanged.
- No user-entered data is lost during validation, navigation or failed saves.
- Usability findings and evidence are recorded in the release checklist.

## Explicit non-goals

- Do not redesign every page in one giant change.
- Do not remove useful functionality just to make the screen look minimal.
- Do not replace clear navigation with hidden gestures or unexplained icons.
- Do not introduce AI chat as the default way to navigate the application.
- Do not make optional institution details mandatory merely to increase a progress percentage.
- Do not claim accessibility or usability compliance without testing.

## Immediate next step

Implement UX-1 as a small, reviewable change, then validate the navigation with representative users before proceeding to the dashboard and setup journey.

## First-time product tour

The product tour is separate from institution setup. The tour teaches users how SchoolOS is organised; setup collects the information needed to operate their institution. Do not combine them into one long compulsory wizard.

### Entry and consent

On the first authenticated visit, show a calm welcome screen:

- Explain the purpose of SchoolOS in one or two sentences.
- Tell the user the tour takes about 2–3 minutes.
- Offer three clear choices: **Take the tour**, **Skip for now**, and **Explore on my own**.
- Do not start moving the user through screens automatically.
- Make the tour available later from Help or the profile menu.

Remember completion or dismissal per user, not just per institution. A teacher joining an already configured school should receive a role-specific tour, not the owner's setup tutorial.

### Seven tour stops

1. **Home — Your daily overview**  
   Explain where important tasks, pending work and today's activity appear. Point out that the home screen changes according to role and permissions.

2. **People — Everyone in your school**  
   Explain how students, guardians, staff and admissions are organised. Demonstrate how a user finds a person, without exposing real private records during the tour.

3. **Academic — Teaching and learning**  
   Show where classes, subjects, attendance, timetable, syllabus, exams and question papers live. Explain the relationship between classes, sections and academic years in plain language.

4. **Finance — Fees and collections**  
   Explain where fee structures, student balances, payments and follow-up live. Do not show or expose actual financial details in sample tour content.

5. **Communication — Keep everyone informed**  
   Show notices, SMS, templates, audience selection and delivery history. Explain that sending a message is a consequential action and requires review before sending.

6. **Institution — Your school's configuration**  
   Explain where the institution profile, logo, academic setup, staff access and school policies are managed. Distinguish institution settings from personal account preferences.

7. **Help and support — Find your way back**  
   Show where users can replay the tour, find contextual help and understand common status messages. End with the next recommended action based on the user's role and setup state.

### Tour interaction design

- Use a lightweight anchored spotlight or side panel, not a full-screen modal on every step.
- Keep each stop to one short explanation and one highlighted area.
- Show a visible step count and progress indicator, such as "3 of 7".
- Provide **Back**, **Next**, **Skip tour** and **Finish** controls.
- Never require users to click a hidden control just to advance.
- If the target is not available for the user's role or current screen, explain it in the panel and provide a safe route to the relevant area.
- Keep the underlying page stable; do not unexpectedly navigate or trigger actions.
- Do not use real student, guardian, staff, fee or message data in tour examples.
- Make the overlay keyboard accessible: focus management, Escape behavior, clear focus indicators, screen-reader announcements and no keyboard trap.
- Respect reduced-motion settings. Avoid bouncing pointers, pulsing targets or rapid animations.
- On small screens, use a bottom sheet or step panel that does not obscure the highlighted control.
- Allow the user to pause, leave and resume later.

### Role-aware tours

The first tour should adapt to the user's role:

- **Owner / administrator:** institution overview, setup, people, academic operations, finance, communication and access controls.
- **Teacher:** assigned classes, attendance, timetable, syllabus, marks and question papers.
- **Accountant / finance staff:** fee collection, balances, payment records and finance reports.
- **Guardian:** their child's overview, attendance, results, fees where permitted, notices and contact options.

Only show destinations the current user is actually allowed to access. Never imply that a role can perform an action it cannot perform.

### After the tour: guided next step

At the end, do not dump users onto a crowded dashboard. Show one recommended next action:

- An owner with an unconfigured institution goes to the first incomplete setup step.
- An invited teacher goes to their profile or assigned-work introduction.
- A guardian goes to the linked child's overview.
- A returning user with setup complete goes to Home.

The user can dismiss the recommendation. It must not block normal navigation.

### Persistence and analytics

Store tour state per user and tour version, for example: not_started, in_progress, completed, skipped. Persist the current step so users can resume after leaving. A new tour version may be offered as an optional update, but must not repeatedly interrupt returning users.

Track only useful, privacy-conscious events: tour started, step completed, tour skipped, tour completed, and help opened. Do not record sensitive page content or student data as tour analytics.

### Tour acceptance criteria

- A first-time user can start, skip, finish and replay the tour.
- Tour content matches the user's role and actual permissions.
- Every tour target exists and is visible at the time it is highlighted.
- The tour does not submit forms, send messages, change settings or mutate school data.
- Users can navigate it using keyboard and assistive technology.
- It works at 360px width, desktop, light/dark themes, Bangla and Arabic/RTL.
- Dismissing or completing the tour never blocks access to the application.
- The tour leads to one relevant next action, not a second wall of setup tasks.

### Implementation order

Build the tour after the navigation information architecture is stable. Otherwise the tour will teach users a navigation structure that is about to change. Implement the tour engine as reusable steps with role-specific content, then add the seven stops and test them with new users.


---

## Next working plan: focused tour, staff tasks, navigation, localization and speed

Status: planned work only. No feature implementation or performance improvement is claimed by this section. Work through the phases in order, keeping each phase independently reviewable and tested. Do not start several large redesigns in parallel.

### UX-6: Rebuild the product tour as an anchored spotlight

The existing tour panel is fixed to a screen corner and its current highlight behavior marks navigation groups. That is not the intended guided experience. Replace it with a target-aware spotlight tour.

Interaction model:

- Each step must identify a real, visible element on the current page using a stable tour target.
- Scroll the target into view before presenting the step. Wait for layout movement to settle before measuring its position.
- Dim the surrounding interface and cut a clear spotlight around the target. Give the target a strong but calm outline, surface elevation and contrast so the user's eye lands there immediately.
- Position the explanation panel directly above the highlighted target, close enough that the relationship is unmistakable. Keep the panel anchored to the target as the viewport changes.
- If there is genuinely insufficient room above the target, use the nearest usable position beside or below it. Do not send the explanation to the opposite corner of the screen.
- The panel should explain the specific control or area, what it is for, and the next safe action. Use a short title, concise description and one optional example.
- Use a restrained focus treatment rather than scaling the target with CSS transforms that could misalign layout, intercept clicks or create visual instability.
- Provide Back, Next, Skip, Pause and Finish. Do not require the user to click a highlighted control to advance unless a step explicitly teaches that interaction and offers a safe, reversible demo.
- Recalculate target position on resize, scroll, zoom and responsive layout changes. If a target is absent or hidden by role permissions, skip it safely or use a role-appropriate alternative.
- On mobile, use a compact anchored panel or bottom sheet that keeps the target visible and does not cover the control being explained.
- Preserve keyboard operation, focus restoration, Escape behavior, screen-reader announcements, reduced-motion preferences and 200% zoom support.
- Avoid fake magnification, flashing, pulsing, auto-clicking or any tour step that mutates real school data.

Acceptance checks: every step points to the correct live element; the explanation appears adjacent and preferably above it; no panel is clipped at viewport edges; the overlay works on desktop, tablet and 360px mobile; keyboard and screen-reader tests pass; no action is performed without the user's explicit input.

### UX-7: Build a daily Task Center for founders and administrators

Create a dedicated **Tasks** area for institution owners/founders and authorized administrators. It should make today's work visible without turning the dashboard into another crowded wall of cards.

Administrator view:

- Show today's tasks first, with overdue and upcoming tasks clearly separated.
- Include a clear **Create task** action.
- Each task has a plain-language title, description, due date/time, priority, optional category, creator and relevant institution context.
- Show task state explicitly: Open, Awaiting acceptance, Accepted, In progress, Completed, Declined, Cancelled or Overdue (overdue may be a derived indicator).
- Provide a staff availability list with each staff member's name, role/designation, active status and declared availability. Do not equate an online session with actual availability. If no availability data exists, show **Availability not set**, not a guessed status.
- Allow an authorized founder/administrator to select a staff member and send a task invitation from the same Task Center.
- Show pending invitations separately from accepted work. Allow an administrator to withdraw or reassign an invitation, with an audit trail.
- Provide useful filters: Today, Upcoming, Overdue, Unassigned, Awaiting acceptance, In progress and Completed.
- Keep task creation short. Put optional details behind an expandable section.

Staff view:

- Show tasks addressed to the signed-in staff member, with due date, priority, context and clear accept/decline actions.
- A staff member must explicitly accept before the task becomes their accepted assignment.
- On acceptance, show the task in **My tasks** and allow status changes to In progress and Completed, subject to permissions.
- If declined, return the task to the unassigned pool and notify the task creator/authorized administrators. Optionally ask for a short reason, but do not force a long explanation.
- Staff must not see other staff members' private task details unless their role permits it.

Assignment semantics (important):

- A task with no accepted owner remains **Unassigned**.
- Sending an invitation creates an **Awaiting acceptance** offer with an invitee, but does not set the accepted assignee.
- Only an explicit acceptance sets the accepted assignee and changes the state to **Accepted**.
- A declined, withdrawn or expired offer returns the task to **Unassigned**, ready for another invitation.
- Keep the offer/invitation history separate from the accepted assignee field so the system never reports a task as owned before acceptance.
- Prevent two staff members from accepting the same task concurrently. Use an atomic conditional update/transaction and return a clear conflict message to the second attempt.
- Record creation, invitation, acceptance, decline, reassignment, status changes and completion in an audit history.

Suggested task lifecycle:

1. **Unassigned** — created and available to be assigned.
2. **Awaiting acceptance** — invitation sent; accepted assignee remains empty.
3. **Accepted** — staff member accepted; accepted assignee is now set.
4. **In progress** — accepted staff member started work.
5. **Completed** — work finished.
6. **Declined / Withdrawn / Expired** — invitation ended; task returns to Unassigned unless cancelled.

Before implementation, inspect the existing membership, staff-profile, role-permission, notification and audit models. Reuse those sources of truth. Do not create a second staff directory or duplicate staff identity. Enforce institution/tenant isolation and role permissions on the server for every read and mutation, not just by hiding buttons in the UI. Define whether founders are represented by the existing OWNER role or require a distinct permission; do not invent a new role if the current permission model can express the capability safely.

Initial release should support task creation, staff invitation, acceptance/decline, reassignment, status changes, due dates, notifications and audit history. Defer recurring tasks, comments, attachments, complex dependencies, time tracking and workload scoring until the basic workflow is proven.

### UX-8: Thorough sidebar and navigation audit

Audit the complete navigation system before changing its visual design. Review desktop, tablet, mobile, keyboard-only, RTL and role-filtered states.

Inspect and resolve:

- Incorrect, missing, duplicate or misleading destinations and labels.
- Active-route matching, including nested routes and routes whose prefixes overlap.
- Whether all roles see the right destinations and no unauthorized destination leaks through the UI.
- Desktop width, scrolling, long labels, collapsed/expanded behavior and institution identity placement.
- Tablet breakpoints and whether icon-only or compressed navigation hides discoverability.
- Mobile tab count, sheet contents, safe-area spacing, scroll behavior, focus return and current-page indication.
- Sidebar/header overlap, sticky positioning, content width, z-index, browser zoom and small laptop viewports.
- Light/dark contrast, hover, focus, active, disabled and high-contrast states.
- Bangla labels, Arabic labels, RTL direction, mixed-direction text and long institution names.
- Consistency between desktop sidebar, mobile navigation, breadcrumbs, page headings and tour targets.

Deliver a route/role matrix and a breakpoint test checklist. Fix navigation logic and accessibility before polishing animation or decoration. Do not hide important destinations merely to make the sidebar look shorter.

### UX-9: Translation completeness across the application

The current translation package exists, but several dashboard and shell strings are authored directly in English, and tour text can silently fall back to English. This must become a systematic localization pass, not a few isolated label replacements.

- Audit every user-visible string in the dashboard, sidebar, header, link-style actions, buttons, empty states, errors, forms, dialogs, tables, notifications and tour.
- Move visible copy into the existing i18n message dictionaries and use the established locale selection mechanism.
- Complete English, Bangla and Arabic values for every key used by each route.
- Replace silent English fallback for required production keys with a development/test warning and a visible, intentional fallback policy. Do not ship blank labels or unexplained English fragments in a translated interface.
- Add automated checks for missing keys, unused keys where practical, interpolation placeholders and locale parity.
- Check pluralization, dates, numbers, currency, punctuation and text expansion.
- Verify Arabic RTL behavior for icons, chevrons, alignment, form controls and mixed Latin/Bangla/Arabic strings.
- Include link-style buttons and header actions in the audit; a link that looks like a button must have the same translated label and accessible name as its destination/action.
- Keep server and client locale selection consistent to avoid hydration mismatches or a page that changes language after loading.

Definition of done: no unexplained untranslated English text remains in Bangla or Arabic views across the audited routes; all interactive controls have localized accessible names; automated locale parity tests pass.

### UX-10: Light-mode and design-token correction

Treat light mode as a functional theme, not merely a palette swap.

- Reproduce the reported problems in an actual browser and identify whether each issue comes from tokens, hard-coded utility classes, native browser controls, third-party components or incorrect theme selection.
- Review the root `color-scheme` declaration and ensure it matches the selected theme, including forced light/dark modes and system preference.
- Audit every shared surface, text, border, muted text, sidebar, input, select, dialog, popover, badge, table, disabled state and focus ring.
- Remove hard-coded dark-only or light-only colors from shared components where they conflict with theme tokens.
- Check contrast for normal text, muted text, placeholder text, icons and focus indicators.
- Test theme switching without a flash, hydration mismatch or stale theme cookie.
- Verify print styles independently; print should remain legible and should not inherit a dark application canvas.

Definition of done: light and dark themes are both readable and consistent across the audited pages, controls and states, with no invisible text or low-contrast interactive elements.

### UX-11: Link and button consistency

Audit every navigation link, button-looking link and action button. Make semantics and appearance agree.

- Use links for navigation and buttons for actions that mutate state or submit forms.
- Standardize primary, secondary, quiet/link, destructive and icon-only treatments.
- Ensure link-style actions remain visibly identifiable and have hover, focus, active and disabled states where applicable.
- Give icon-only controls accessible names and tooltips where useful.
- Check minimum touch targets, focus visibility, visited/contrast behavior and RTL spacing.
- Prevent nested links/buttons and accidental form submission.
- Ensure loading, pending, success and error states are explicit and prevent duplicate submissions where necessary.
- Review the shared button component and all local one-off link classes; consolidate only after checking existing route behavior.

### UX-12: Dashboard redesign and localization

After navigation and shared controls are stable, make the dashboard the daily command center.

- Show institution, academic year and current role clearly.
- Prioritize actionable attention items and today's work.
- Add a role-aware Task Center summary for founders/administrators and a **My tasks** summary for staff.
- Keep setup progress compact and only prominent while setup is incomplete.
- Remove duplicate module directories and redundant KPI cards.
- Provide useful empty states, clear dates and direct actions.
- Load only the data required for the current role and visible dashboard sections.
- Localize every title, description, hint, status, action and empty state.
- Do not expose finance, admissions or student data to roles without permission.

### PERF-1: Measure performance before optimizing

The reported slowness needs a reproducible baseline. Do not start by adding caching everywhere; stale school data and cross-tenant cache mistakes are not performance improvements.

Measure on a representative low/mid-range device and realistic network:

- Cold and warm navigation to dashboard and the most-used admin routes.
- Server response time and database query duration/count.
- Largest Contentful Paint, Interaction to Next Paint, Cumulative Layout Shift and total JavaScript transferred.
- Client hydration and long tasks.
- Image/font loading and layout shifts.
- Time spent in authentication, membership lookup, setup progress and dashboard KPI queries.
- Slow routes and expensive MongoDB queries, including missing or ineffective indexes.

Record baseline numbers and the exact environment before changing code.

### PERF-2: Optimize verified bottlenecks one at a time

Prioritize measured causes:

1. Remove duplicate or unnecessary database round trips; parallelize independent reads where safe.
2. Select only required MongoDB fields and use lean reads for read-only queries.
3. Add or adjust indexes only after examining query patterns and explain plans.
4. Avoid repeating membership, institution, setup and permission lookups within the same request.
5. Split heavy client components and defer non-critical UI only where it improves real loading/interaction metrics.
6. Optimize images, fonts and route-level JavaScript; avoid loading large assets on every page.
7. Add caching only for data with a documented freshness and tenant/role-safe cache key. Never cache private institution data across tenants.
8. Review expensive dashboard aggregation and avoid querying data for hidden or unauthorized widgets.
9. Check loading states and skeletons so perceived speed improves without pretending data is ready.

After each change, rerun the same baseline tests and compare the numbers. Keep or revert changes based on evidence.

### Delivery order and working rules

Work through this sequence, with a separate small PR or reviewable commit for each phase:

1. **Audit and reproduce:** sidebar/navigation, light mode, untranslated dashboard/shell strings, link/button inconsistencies and slow routes. Record screenshots, routes, roles and baseline performance.
2. **Sidebar and shared shell:** fix navigation correctness, responsive behavior, active states and accessibility.
3. **Localization foundation:** complete the shared shell and dashboard translations; add missing-key tests.
4. **Light mode and shared controls:** correct theme tokens, native controls, links and buttons.
5. **Dashboard:** simplify daily priorities and integrate role-aware task summaries.
6. **Task Center data model and permissions:** define task lifecycle, tenant boundaries, concurrency-safe acceptance and audit events before building the UI.
7. **Task Center workflows:** founder/admin creation and invitations, staff availability, acceptance/decline, reassignment and staff My Tasks.
8. **Anchored tour:** build after navigation and dashboard targets are stable; teach the real interface, not a temporary layout.
9. **Performance optimization:** address the bottlenecks measured in phase 1 and verify every improvement.
10. **End-to-end validation:** test owner/founder, administrator, teacher, finance staff and guardian experiences; desktop/tablet/mobile; light/dark; English/Bangla/Arabic/RTL; keyboard/screen reader; permission-denied and tenant-isolation cases.

Each phase must include typecheck, lint, relevant unit/integration tests and a manual browser check. For task workflows, test duplicate acceptance, declined invitations, reassignment, expired invitations, unauthorized access, cross-institution IDs and audit history. For the tour, test missing targets and responsive repositioning. For performance, include before/after measurements.

Do not mark a phase complete because the code compiles. Record what was actually tested, what remains unverified and any known limitations. Preserve the existing release-verification gates.


---

# Product lifecycle roadmap: from school setup to the next academic year

Status: planned scope, not a claim of implementation. Current feature status belongs in docs/PROGRESS.md.

## Product thesis: run the work, not just store records

SchoolOS should not be a pile of disconnected modules. The same verified school, student, guardian, staff, class and exam records should flow through admissions, attendance, fees, timetable, examinations, admit cards, results, guardian communication and academic-year rollover.

The differentiator is workflow continuity:
- One verified record is reused instead of being entered again in each module.
- Every role sees its next useful action, blockers and work owner.
- Setup checks dependencies and explains why a step matters.
- Work moves through assignment, acceptance, review and completion.
- Official outputs are generated from approved source records and changes are auditable.
- Institution rules are configurable; school and madrasa differences are not hard-coded.

## End-to-end lifecycle

Institution and policies → academic structure → rooms and resources → staff and responsibilities → admissions and enrollment → daily operations → examinations and seating → results and promotion → next academic year.

### Stage 0 — Pilot trust foundation

Complete the existing release gate before real child data: deployed preview on a MongoDB replica set, real SMS and storage checks, backup restore, browser and print review, PDPA/legal review and production bootstrap configuration. Keep demonstrations synthetic.

### Stage 1 — Institution identity and policy

Confirm institution identity, type, address, contacts, timezone and default language. Configure academic calendar, working days, holidays, shifts, grading, attendance, fees, admissions and communication rules. Show required blockers separately from optional improvements. Policy changes need effective dates and audit history.

### Stage 2 — Academic structure

Create academic year and terms, grade/class levels, sections, subjects and subject mappings. Define periods/shifts where needed. Assign academic coordinators and approval responsibilities. Reuse existing academic-year, grade-level, section, subject and timetable records; do not create a parallel class hierarchy.

### Stage 3 — Rooms and ideal classroom setup

Build a Rooms and Resources capability. A section is an academic group; a classroom is a physical place. Keep them as separate records connected through schedules.

Room profile:
- Room code/name, building or location label, floor and room type.
- Safe usable capacity, desk/chair count and layout (rows/columns or manually editable map).
- Board/display, projector, power, lighting, ventilation/fans, storage and teaching equipment.
- Accessibility details and supported accommodations.
- Responsible person, last-checked date, notes and maintenance state.

Institution-configurable classroom readiness checklist:
- Safe capacity and usable desks/chairs verified.
- Clear teacher sightlines and student movement paths.
- Adequate lighting and ventilation.
- Board/display visible from assigned seats.
- Fans, lights, power and required equipment working.
- Floor, desks and board clean; waste arrangements available.
- Drinking water and age-appropriate sanitation access nearby.
- First-aid location and emergency exits/routes known.
- Accessibility needs considered and paths kept clear.
- Teaching materials, storage and class resources prepared.
- Room condition, maintenance issue and responsible staff recorded.

Use honest states: Ready, Needs attention, Not checked. Never call this a safety certificate. Institutions must adapt the checklist to age group, local conditions and their own policies.

Workflow: add rooms → verify readiness → link sections to preferred rooms → allocate rooms to timetable periods → detect double-booking, over-capacity and unavailable-room conflicts → print room inventory/readiness report.

Start with a single-campus model and a building/location label. Do not add multi-campus authorization until the existing Campus scope and branch permissions are deliberately designed.

### Stage 4 — Staff, responsibilities and role preview

Invite staff, confirm roles/profiles, assign teachers to sections and subjects, and assign operational responsibilities. Use the Task Center for work requiring an owner, due date, acceptance and completion evidence. Leadership should see unaccepted offers and unassigned work.

#### New feature: Preview the application as a lower-ranked role

Add a View as / Role preview control in the account or workspace menu.

- A user can preview only roles below their own authority, based on an explicit centrally defined hierarchy. Do not infer hierarchy from label order or UI visibility.
- Show only roles with a real supported workspace/portal. A role without an implemented experience must be labelled unavailable, not represented by a fabricated screen.
- Preview navigation, dashboard composition, visible modules, labels, empty states and role-specific guidance.
- Keep a persistent banner: “Previewing as [role]” with a clear Exit preview action.
- This is a preview, not a login as another person.
- The selected preview role must never replace the real authenticated actor in server authorization. Every server action authorizes the real actor.
- Preview is read-only. Hide/disable mutations and explain why. Never send SMS, edit records, publish results, alter marks or change fees from preview mode.
- Do not expose an individual staff member’s private data. Use synthetic examples or safe anonymized aggregates. Actual-user support access, if ever needed, is a separate audited feature.
- Keep preview state local to the current session; never change membership or persisted role.
- Log entry/exit for security diagnostics without logging sensitive page content.

Implementation:
1. Define and test role hierarchy separately from permissionMatrix. Fewer permissions do not automatically mean lower organizational rank.
2. Build a server-produced preview view model; selected role controls presentation only.
3. Keep actual actor authorization, institution scope and target-role presentation context separate in types and services.
4. Prove preview cannot invoke mutations, read another tenant, reveal restricted records or switch to an equal/higher role.
5. Test owner → teacher, owner → accounts, admin → teacher and supported portal previews.
6. Add accessible selector, persistent banner, keyboard behavior and one-click exit.

Role preview is not impersonation. It lets leadership inspect the experience without borrowing another person’s identity or privileges.

### Stage 5 — Admissions and enrollment

Receive/enter application → review according to school policy → approve, reject or request correction with reason → atomically convert accepted application into one student record → assign academic year, grade, section, guardian and student number → confirm fee plan and communication consent → provide guardian access only to linked children.

Extend the existing admissions and atomic conversion flow. Do not create duplicate students when a learner changes section or year.

### Stage 6 — Daily school operations

The dashboard answers: What must happen today? What is blocked? Who owns the next action?

- Attendance: class register, missing attendance, reasoned corrections and follow-up.
- Teaching: today’s timetable, syllabus progress and assigned work.
- Fees: due items, collections, receipts, arrears and exceptions.
- Communication: notices, SMS review, delivery state and uncertain sends.
- Tasks: assigned, awaiting acceptance, overdue and completed.
- Student support: minimum permitted information and a clear referral path.

Avoid making staff scan every module or duplicating the same to-do list in several places.

### Stage 7 — Examination lifecycle

Treat exams as a controlled workflow:

1. Plan exam, academic year, classes, sections, subjects, grading policy and pass rules.
2. Prepare papers, full marks, dates and start/end times; review question papers.
3. Create exam sessions and detect student, teacher, room and time conflicts.
4. Allocate rooms and validate capacity.
5. Create seating plan: assign each candidate one seat per exam session; prevent duplicate seat/candidate allocations; support room layout, seat labels, invigilators and approved accommodations.
6. Approve and publish a versioned schedule.
7. Generate admit cards from approved schedule and enrolled candidate data: institution, student identity, class/section, sessions, dates/times, venue/room and seat where applicable. Add unique serial and optional signed verification code that exposes no personal data. Provide preview and controlled reissue.
8. Conduct exam: print room-wise seating charts, invigilator copies and attendance/absence lists. Record exceptions without silently changing the roster.
9. Enter marks with teacher section/subject scope and maximum-mark validation.
10. Review, approve and resolve discrepancies with audit history.
11. Publish results through authorized leadership.
12. Correct published results only through versioned, reasoned and approved correction.

Seat-plan rules:
- Room capacity cannot be exceeded.
- A physical seat cannot be assigned to two candidates in one session.
- A candidate cannot be assigned to two seats/rooms in one session.
- A candidate cannot have overlapping exam sessions.
- Invigilators cannot be double-booked where sessions overlap.
- Spacing rules (for example, separating candidates by section or roll) are institution-configurable, not universal.
- Accommodation details are visible only to staff who need them.
- Approved plans are versioned; changes after approval record who changed what and why.
- Manual adjustments remain possible but are validated; opaque automatic seating is never the only option.

Existing exam setup, marks, approval, publishing, admit-card PDF, routine PDF and marksheet PDF are foundations. The current admit-card generator already exists. Enhance it to consume approved session data and room/seat allocation rather than building a duplicate. Progress notes identify missing exam start times and remaining PDF locale/visual review.

### Stage 8 — Results, promotion and academic-year rollover

Review published results and corrections → apply institution-approved promotion rules → identify promoted, retained, transferred, graduated and withdrawn students → create next academic year/sections → carry forward only approved records → reconcile subject mappings, teacher assignments, rooms and timetable → close prior year as read-only except audited corrections/reports.

Never auto-promote or silently move students. The institution reviews the batch and its exceptions before committing.

### Stage 9 — Guardian communication and institution review

Send approved notices to the right audience. Guardians see only permitted attendance, timetable, results, fees and notices. Leadership sees exception reports for missing attendance, unreviewed marks, arrears, unresolved tasks, room readiness and delivery failures. Each report links to the record/action that resolves the issue.

### Stage 10 — Continuous improvement

After the core lifecycle is dependable: scoped PWA/offline workflows, private document UI and retention controls, OCR/import with human verification, real AI only after retention/budget/privacy review, focused document studio for papers/notices/certificates/routines/syllabuses (not a general Word clone), and routine/timetable assistance with deterministic validation.

## How SchoolOS should ease real operational problems

| School problem | SchoolOS response | Why workflow continuity matters |
|---|---|---|
| Re-entering student/class details | One source of truth reused across workflows | The same verified record feeds attendance, exams, fees, admit cards and guardian portal |
| Owners cannot see what is incomplete | Dependency-aware readiness and actionable blockers | Shows the next blocker and owner, not a decorative percentage |
| Leadership cannot understand staff screens | Safe role preview | Reveals UX/permission gaps without impersonation |
| Verbal tasks are forgotten | Invitation, acceptance, due date and audit history | Unaccepted work remains visibly unassigned |
| Rooms and sections are planned separately | Room inventory linked to sections/timetable | Detects capacity and double-booking before the school day |
| Exam logistics live in separate paper lists | One approved exam plan feeds rooms, seating, admit cards and attendance | Avoids inconsistent dates, rooms and candidate lists |
| Promotion causes repetitive manual work | Reviewed academic-year rollover | Reuses records while preserving human approval |
| Users face too many modules | Role-specific next action and contextual guidance | Staff see their work, not the database schema |

## Delivery sequence

1. Reconcile progress documentation with the current Task Center and anchored tour implementation.
2. Complete pilot gate and existing UX browser verification.
3. Finish sidebar, localization, theme, shared controls and dashboard role views.
4. Implement safe role preview and security tests.
5. Validate institution setup dependencies and readiness engine.
6. Build room inventory and classroom readiness.
7. Link rooms to sections/timetable with capacity and conflict validation.
8. Complete staff task notifications and only add declared availability if staff can maintain it.
9. Verify admission-to-enrollment continuity and no duplicate student records.
10. Integrate daily attendance, timetable, syllabus, fees, communication and tasks around role-specific next actions.
11. Add exam session start/end times, room allocation and conflict checks.
12. Build seating plan, invigilator allocation, accommodations and printable room plans.
13. Enhance existing admit cards from approved sessions and seating data; add unique ID/reissue and visual review.
14. Complete results, promotion and academic-year rollover.
15. Close guardian communication and leadership exception dashboards.
16. Measure performance and complete role/device/locale/accessibility testing.
17. Only then expand into offline, OCR, real AI and document studio.

Every phase must record: user problem, current behavior, proposed workflow, data model, permissions, failure/recovery paths, migration, tests, manual acceptance evidence and explicit non-goals.

## Acceptance gates

- Role preview cannot grant permissions, mutate records or reveal private staff/student data.
- Room and seat allocation enforce institution scope, capacity and uniqueness on the server.
- Exam schedule changes after approval are versioned and audited.
- Admit cards use the approved exam version and never include another student’s data.
- Promotion and rollover require human review and produce exception reports.
- Every workflow supports English, Bangla and Arabic/RTL before being called complete.
- Mobile, keyboard, screen-reader, reduced-motion, light/dark and print checks are recorded.
- Performance is compared against a reproducible baseline.
- Green CI or a source diff alone never means production-ready.
