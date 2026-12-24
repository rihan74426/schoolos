# Performance sprint (pilot blocker)

Baseline commit: eb8acab. Verify the preview against main in the same region, network, role, seed school and browser.

## First pass

- Setup only needs existence checks, not full counts; all eight filters keep their tenant scope.
- Render the logo metadata once per server render for the same institution. No shared cross-user cache.
- On Home the finance tile needs overdue count, not the whole institution's invoice history. Narrow the first aggregation match to OPEN and due before today; reuse the exact same balance and fee-accrual implementation. The finance summary itself is unchanged.
- Stream the dashboard body behind a skeleton after authentication and the staff-profile check. Keep the setup/KPI ordering and all authorization checks intact.
- The prior pilot benchmark had no InstitutionPolicy, so the collection summary exited early. Seed a policy and assert real invoice and overdue counts.
- `SCHOOLOS_PERF_LOG=1` on preview only: Vercel function logs show named timings for membership/auth, tour, profile, setup and aggregate KPIs. No ids, inputs, personal information, or error text are logged. Disable after diagnosis. Timings may overlap, so do not add them as if sequential.

## Region check without console access

`GET /api/cron/latency` with `Authorization: Bearer $CRON_SECRET` (same secret as the other cron routes) returns the function region, cold-start flag, connect time and the median/max database round trip over 7 pings. No hostnames or data. A page makes 5 to 20 round trips, so a median above ~30 ms means the function and the Atlas primary are far apart; above ~15 ms is worth a look. Run it 3 times (first is cold). Vercel region: Project Settings > Functions; Atlas: cluster region in the Atlas console.

Note: the earlier "fee summary 1 ms / 1 call" in the pilot baseline was this same missing-policy early return, so that number is not valid; the fixed benchmark in `perf-baseline.test.ts` seeds a fee policy.

### First probe result (2026-12-24)

Function region `iad1` (Virginia), Atlas cluster in Mumbai (`ap-south-1`). Warm round trip about 200 ms, cold connect about 1.8 s, cold first pings 800 ms+ (new connections cost several round trips each). A page makes 5 to 20 sequential round trips, so 1 to 4 s of every page is distance, not code.

Fix: `vercel.json` pins functions to `bom1` (Mumbai), the Atlas region. It is present at the repo root and in `apps/web` because only the file in the Vercel project's Root Directory is read. After deploy, call the probe again: expect `functionRegion: "bom1"` and a median under 15 ms. Vercel Project Settings > Functions > Function Region must not contradict it (the file wins for deployments from git). Users in Bangladesh are about 30 to 60 ms from Mumbai, which is the right place for both. Do not move Atlas.

## Measurement protocol (before merging)

1. Check the deployed **function region** and Atlas **primary region** in their consoles. Keep application functions close to the database; also test from Bangladesh. Do not change Atlas region/hosting plan without approval. Check cold/warm function latency, connection startup, database index and pool wait; no assumption about region from source code.
2. Use a synthetic pilot school (600 students, 24 sections, 3,600 invoices). Sign in once as owner and teacher. Measure 10 warm clicks and 3 fresh page loads on each route, preserve browser logs without session tokens, identifiers or student records.
3. Record median and maximum for small samples (p95 once enough measurements are collected): click to first useful content, click to data ready, navigation request TTFB, LCP, INP, CLS, transferred JS, failed requests. Capture network waterfalls (no raw HAR shared unless scrubbed). Test on a real Bangladesh mobile network and desktop.
4. Repeat Dashboard → Students → Profile → Attendance → Fees → Exams → Dashboard using the **same** dataset and conditions on preview. Test back/forward, theme/language changes, cold visit, and warm navigation.
5. Run full CI (including amended performance and invoice tests). Confirm pending attendance, fee counts, staff tasks, permission and tenant isolation are still correct. Record the evidence in RELEASE-CHECKLIST. Do not declare improved speed from local MongoDB timing alone.

## Follow-up only after evidence

- P0: measure slow requests by stage; if the Mongo round trips dominate, profile the hot queries and use explain('executionStats'); tune only indexes that serve observed filters, and verify index deployment. Keep the connection reusable and enforce transactions in production.
- P0: if cold starts dominate, measure loaded server modules and placement; assess Vercel/Atlas region alignment and safe connection/index provisioning before changing pools or autoIndex.
- P1: if page work dominates, stream noncritical reads, remove duplicate queries, keep client islands small. Separate route-level skeletons from blocking layouts. Test selective prefetch on the most visited pages rather than prefetching every menu link.
- P1: add client navigation and Web Vitals instrumentation, capturing only aggregate metrics; no child data, record IDs, or private URL query parameters.
- P1: measure PDF/report generation separately from everyday navigation; move genuinely slow jobs out of the interaction path.
- P2: keep PWA static asset cache; never publicly cache authenticated pages, fee balances, attendance or student records. No broad revalidation, permission shortcuts, unsafe offline cache or unmeasured infrastructure upgrade.

## Proposed performance targets (not current results)

- Warm common navigation: useful feedback within 100 ms, useful content under 1 s median and under 2 s p95.
- Cold initial LCP at 75th percentile ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.
- Server stage p95 and constrained route timings: establish baseline first, then improve worst contributors with one change per measured slice.
