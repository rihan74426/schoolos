# Admin shell audit (UX-8, phase 1-2)

Source: code reading of `components/admin/admin-shell.tsx`, `nav-link.tsx`, `mobile-nav.tsx`, `lib/admin-nav.ts`, `app/tokens.css`, `tailwind.config.mjs`. Not tested in a signed-in browser (no Clerk keys here).

## Fixed in this PR
| Finding | Fix |
|---|---|
| Sticky header `bg-surface/85` and action bars `bg-surface/90` rendered transparent: colours were plain `var()` strings, so Tailwind emitted no CSS for opacity modifiers | `surface` colour is now a function that emits `color-mix(...)` for modifiers (verified by compiling with the Tailwind CLI) |
| Letter-spacing on sidebar group, brand and role labels breaks Bangla/Arabic joining | Removed in the shell |

## Open (later phases)
| Finding | Phase |
|---|---|
| ~~Hard-coded English in shell: "ADMIN WORKSPACE", aria-labels, role label from raw enum, "Go to Home"~~ fixed in the i18n PR | 3 (i18n) |
| `tracking-[0.12em]` on page-level eyebrows (page-heading, select-school, welcome, dashboard, onboarding, join, landing) | 3/4 |
| ~~`color-scheme: light dark` stays system-driven~~ fixed | 4 |
| ~~`--text-2` on `--surface-2` 4.2:1~~ now 5.2:1 | 4 |
| No nav entry: `/admin/reports`, `/admin/hostel` (stub), `/admin/academics/grading` (stub), `/admin/setup` (linked from dashboard only) | 2 follow-up: decide link or remove |

## Route / permission map (nav)
| Area | Entry | Permission |
|---|---|---|
| Home | dashboard | none |
| People | students / admissions | student:read / admissions:write |
| Academic | attendance, timetable, syllabus, exams, papers, hifz | attendance:submit, structure:read x2, exams:read, papers:read, hifz:read |
| Finance | fees | fees:read |
| Communication | notices | notices:send |
| Institution | setup | structure:read |

Areas with no allowed item are hidden (`buildNav`).

## Breakpoint checklist (to run signed in)
- [ ] 360px: bottom nav does not cover content or sticky bars
- [ ] 768px: sidebar/bottom-nav switch, no double nav
- [ ] 1280px: sidebar scrolls independently
- [ ] Light, dark and system themes; header readable over scrolled content
- [ ] bn and ar (RTL): labels not clipped, icons mirror
