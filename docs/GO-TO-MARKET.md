# SchoolOS: vision, network plan, business model and persuasion

Not a promise and not a market study. Every number below is a hypothesis to test in the pilot, and no figure here comes from data. Product status lives in `docs/PROGRESS.md`; the public page is `app/page.tsx` (copy in `lib/landing-copy.ts`, English and Bangla).

## 1. Vision and positioning

**Vision**: every Bangladeshi school and madrasa runs on trustworthy records, parents always know, and teachers carry a professional reputation that outlives any one job.

**Positioning**: the calm, trustworthy operating system for one institution first. A national network is a consequence of many institutions trusting it, not the starting product.

**Promise we can keep today**: your rules, your records, nothing changes without a trace, parents informed by SMS they agreed to.

## 2. Who

| Role | What they care about | What moves them |
|---|---|---|
| Owner or principal (buyer) | Reputation, fee leakage, parent complaints, control | Seeing arrears and attendance in one view; audit trail |
| Accounts or admin (champion) | Fewer errors, fewer disputes | Receipts, arrears report, CSV import |
| Teacher (user, can block) | Time, fear of looking incompetent | Attendance in a few taps, phone-friendly, Bangla |
| Guardian (indirect) | Safety, fees, results | SMS they opted into, own-child portal |

First segment to pick (decision for the founder): private Bangla-medium schools or Qawmi/Alia madrasas. Pick one for the pilot; copy, hifz tracking and Arabic layout favour madrasas.

## 3. Psychology we use (honest versions only)

1. **Loss aversion**: lead with what is lost today (records, fees, parent trust), using the school's own arrears and attendance gaps once their data is in. No invented statistics.
2. **Trust before features**: walled schools, audit trail, opt-in SMS, synthetic data until legal review. The page says this early. In a trust-poor market, safety claims we can show beat feature lists.
3. **Commitment ladder (small reversible steps)**: see a demo, then a synthetic-data sandbox, then one class, then the whole school. Every step has a data export so leaving is easy. Easy exit lowers fear of entering.
4. **Pride and status**: the school logo prints on every report card, receipt, notice and question paper (placement is the school's choice). A professional-looking document is the visible win a principal shows parents and the board.
5. **Reciprocity**: give something useful before asking for commitment, such as the printable routine, the question-paper composer and the arrears sheet in the sandbox.
6. **Effort reduction**: Bangla first, 360px phones, CSV import, SMS-first parents, tap attendance. Every extra step loses a teacher.
7. **Social proof, only real**: after the pilot, named schools that agreed in writing, with their own words. Until then none. No fake logos, counts or testimonials.
8. **Authority**: PDPA review done, backup restore proven, uptime and audit evidence. Publish what we have verified (the L1 to L4 levels in `RELEASE-CHECKLIST.md`) and nothing else.

**Not allowed**: fake scarcity or countdowns, hidden costs, locked-in data, confirm-shaming, pre-ticked consent, pressuring guardians to opt in, messaging children. Guardian SMS consent stays opt-in.

## 4. Network plan (gated, not scheduled)

| Stage | What it is | Entry gate |
|---|---|---|
| 0. One school | Full term without lost records, leaks or duplicate payments | `RELEASE-CHECKLIST.md` complete, pilot validated |
| 1. Cluster | Nearby schools opt in to share what they choose: question banks, teaching material, a substitute-teacher list | Several schools running independently; demand heard from them, not assumed |
| 2. Teacher profile | A teacher-owned professional profile (subjects, qualifications the school verified, experience) that moves between schools | Separate privacy and legal review of teacher data |
| 3. National network | Institutions and teachers find each other: hiring, resource exchange, shared standards | Stages 1 and 2 used by real people |

**Hard design rule** (it protects the zero-leak goal): student records never leave their school. A network layer is a separate, deliberately published surface (teacher profile, shared resource) that sits outside the tenant-scoped models. It must be reviewed on its own, because `tenantPlugin` would otherwise block it and a quick bypass would break isolation. Nothing is shared by default; every item is opt-in and revocable.

**Why a network could form**: teachers change schools, and question papers and teaching material are reused. Those are the two things a school can give away without exposing a child.

**Risks**: teachers' fear of being tracked; schools guarding "their" material; the legal basis for teacher data; running two layers (private tenant data, public profile) without mixing them.

## 5. Revenue hypotheses (test, do not assume)

- **Subscription** per active student per month with a school minimum. Hypothesis only. Test three price points in pilot conversations and note what the owner compares it with (accountant time, printing, lost fees).
- **Setup and training fee** for onboarding, CSV import and staff training. Real effort in a first deployment.
- **SMS cost stays with the school** (each school uses its own provider, already built), so no SMS margin and no surprise bills.
- **Later, only after the network exists**: recruitment listings, premium shared resources, payment-gateway integration (not built; bKash or Nagad terms unknown).

**Before any price goes public**: three owners interviewed, one pilot school's time-saved and fees-collected measured, and the founder's costs per school (support, hosting, SMS handling) known.

## 6. What to measure in the pilot

North star: **school days with complete attendance and the alerts sent**.

Also: time to take attendance per class; share of guardians who consent; arrears collected after reminders; marks entered before the deadline; support questions per week; teachers using it unprompted in week 4. Write down what would make the founder stop or change course, before the pilot starts.

## 7. Messaging bank

- Tagline: "Run your whole school from one calm place." Bangla: "পুরো প্রতিষ্ঠান চলুক এক জায়গা থেকে, নিশ্চিন্তে।"
- Objection "Is our data safe?" Answer: each school is walled off, every change is recorded, pilots use synthetic data first, real data only after a legal review.
- "Our teachers are not good with computers." Answer: attendance is a tap on a phone; start with one class.
- "What if you shut down?" Answer: you can export your students, attendance and fees at any time. (Check this is true for every dataset before saying it; today exports cover students, attendance, fee collection and arrears.)
- "Is there a cost for SMS?" Answer: you use your own provider and pay it directly.
- 5-minute demo order: parent gets an absence SMS, then the attendance tap, then arrears and receipt, then the report card with the school's logo, then the audit trail.

## 8. Channels to try (cheap, local, verifiable)

Principal-to-principal referrals after the pilot; school-owner and madrasa-teacher groups on Facebook and WhatsApp; local education-office and board contacts; an in-person demo with a printed report card; a 2-minute Bangla demo video. Measure source of every enquiry.

## 9. Decisions needed from the founder

1. First segment: school or madrasa.
2. Public contact email (`NEXT_PUBLIC_CONTACT_EMAIL`); until set, the pilot button goes to sign-in.
3. Legal entity and brand name for the public page.
4. Which pricing experiment to run.
5. The pilot school and a named champion there.
