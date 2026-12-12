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
- The Settings page is a long, single route containing academic years, classes, staff invitations, subjects, teaching assignments, branding, public admissions, school rules, and grading schemes.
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
