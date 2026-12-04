# LIFE Performance Optimization Report

## Executive summary

Implemented two measured calculation-path optimizations and a Super Admin-only, live performance view. The KP historical backtest benchmark improved by about 10.7x on a deterministic synthetic workload. Ephemeris integrity checks now reuse a bounded process-local verification result while still rechecking file metadata and hashing changed assets. Calculation outputs remained identical in the repeatability checks.

No production database was accessed or changed. No migrations, SQL, database writes, or deployment were run. The report's timings are local microbenchmarks, not production service-level measurements.

## 1. Initial baseline

| Area | Baseline |
| --- | --- |
| Chart calculation | Six identical calls: cold 250.60 ms; warmed median 50.96 ms, with warm samples from 44.02–61.97 ms. A separate 16-call run had a cold first call of 908.89 ms, demonstrating substantial initialization and runtime variance. |
| Ephemeris verification | Reading and SHA-256 hashing the two bundled assets (1,788,826 bytes total) had a 9.559 ms median over 10 samples. |
| KP backtest | 1,500 synthetic verified events, 1,500 candidate periods, 150 profiles, and 150 coverage records: 756.14 ms cold; 145.70 ms median across the five subsequent samples, which included JIT warm-up variance. |
| Chart memory | Across 96 chart calls with garbage collection between groups, heap used remained about 10.7–10.8 MB. RSS rose from 80.8 MB to about 100.5 MB, then plateaued. |
| Initial route JavaScript | Home: 425,371 bytes. Super Admin: 439,086 bytes. These are uncompressed build-manifest sizes. |
| Existing tests | 646 tests passed before changes. |

The chart benchmark is sensitive to Swiss Ephemeris initialization, JIT compilation, native allocations, and system load. Its short-run timing is directional, not a statistically controlled production benchmark.

## 2. Bottlenecks and audit findings

- `calculateBirthChart` parsed the ephemeris manifest, read every bundled asset, and SHA-256 hashed the assets on each call.
- `evaluateKpBacktest` repeatedly scanned global coverage and candidate collections. In particular, event-to-candidate overlap and false-positive checks formed cross-product scans; incompatible event IDs were also searched repeatedly in an array.
- Chart generation still performs Swiss Ephemeris calculations, divisional charts, dasha and panchanga work, and a 900-day transit calculation. These accuracy-sensitive computations were not skipped or rounded.
- The homepage loads its own presentation components and does not import the calculation engine. No speculative React memoization was added. Existing listener and observer cleanup was found; no `setInterval` usage was found in the audited source.
- The learning catalog performs batched reads and maps progress by lesson rather than issuing a query per lesson. It returns the published catalog without pagination; current database load and catalog growth were not measurable without database access.
- The KP dashboard uses bounded pagination (maximum page size 100) and a repeatable-read snapshot. No database indexes, query plans, query counts, or production latencies were measured.

## 3. Changes implemented

### Calculation paths

- Added a single-entry, process-local cache for the verified ephemeris manifest and asset identities. The cache is bounded and stores no chart or personal-report data.
- The cached manifest and nested asset records are frozen before returning, preventing callers from mutating shared cache state.
- Manifest and asset identity includes device/inode, size, modification time, and change time. A changed identity triggers SHA-256 verification; files are checked again after hashing to detect changes during verification. The existing integrity error remains explicit.
- Grouped KP coverage and event/candidate intervals by profile and category. Sorted interval indexes with prefix maximum end-times support strict overlap checks with binary search instead of scanning every event against every candidate.
- Replaced repeated incompatible-ID array membership checks with a `Set`. Dasha matching still requires all three lords to match.
- Did not add a cache for calculated charts or saved reports, avoiding stale results and cross-user private-data risks.

### Performance dashboard

- Added a Performance section to the Super Admin dashboard. The page and API both enforce Super Admin access; the API does not sample runtime data before authorization.
- Shows the current Node.js worker's RSS, heap, external memory, cumulative CPU time, uptime, endpoint request round-trip, and supported document navigation timing.
- Polling occurs only while the page is visible; requests, timers, and the visibility listener are cleaned up.
- The panel is dynamically loaded when selected. Its 8,697-byte JavaScript chunk is separate from the initial Super Admin route bundle.
- Database query latency, slow endpoints, cache hit/miss rates, application error rates, background tasks, CPU utilization percentage, and historical metrics are explicitly marked “Not collected.” No history is persisted.

## 4. Before/after measurements

### KP backtest

The same deterministic in-memory workload was run against `evaluateKpBacktest` before and after the change. Comparing the median of the last three baseline samples (136.41 ms) with the median after two warm-up calls (12.79 ms) gives about a **10.7x speed-up**. The optimized run's median excluding its first call was 13.30 ms.

Both runs returned the same expected result: `ready`, sample size 1,500, 150 profiles, 1,500 detected events, 1,500 correct Dasha windows, and zero false-positive periods. This is a synthetic benchmark, not a claim about production dataset performance.

### Chart calculations and integrity checks

- Repeated chart calls retained the same result hash (`0bc7d466…`) before and after.
- After optimization, 20 warmed chart calls had a median of 46.62 ms and a p90 of 58.24 ms. Compared with the initial warmed median of 50.96 ms, this is about 8.5% lower, but the samples are noisy and do not establish that the full-chart improvement is statistically significant.
- The isolated manifest/asset integrity lookup measured 0.162 ms median after verification, versus 9.559 ms for repeated asset reads and hashes. The material improvement is removal of repeated asset I/O and hashing when the files remain unchanged.

### Memory and route bundles

- After optimization, heap used again remained about 10.7–10.8 MB over 96 chart calls. RSS reached about 100.7 MB and plateaued, similar to baseline; no memory reduction is claimed. The observed RSS behavior is consistent with warm-up/native allocator retention, not demonstrated JavaScript heap growth.
- Final initial-route JavaScript: Home 425,501 bytes (+130 bytes, about 0.03%); Super Admin 444,225 bytes (+5,139 bytes, about 1.17%). Estimated Brotli sizes for the final routes are 72,835 bytes and 75,629 bytes respectively.
- The performance panel's separate deferred chunk is 8,697 bytes raw (2,535 bytes with Brotli compression). Compressed figures are local estimates, not measured HTTP transfers.
- Browser-based page-load and navigation benchmarks were not run. The dashboard exposes actual Navigation Timing values when available, but this report does not claim a before/after paint or user-perceived-load improvement.

## 5. Correctness verification

- Existing chart receipt hashes remained identical for repeated inputs.
- The integrity-cache test confirms unchanged assets reuse the immutable cached manifest and a changed same-size asset is rejected after its metadata changes.
- Backtest tests cover matching Dasha lords and strict interval boundaries, including candidates that touch but do not overlap an event.
- No astronomical precision, timezone resolution, calculation rounding, historical report behavior, or saved data was changed.
- No independent astrology reference dataset was used for this performance task; no new accuracy claim is made.

## 6. Database, caching, and query findings

- No database connection, SQL statement, query plan, migration, schema change, or database write was performed.
- Existing Prisma client reuse and the learning/KP query patterns were inspected in code only. Learning catalog/progress reads are batched; progress is associated to lessons in memory. Catalog pagination and production query latency remain unverified.
- The new cache is limited to ephemeris integrity metadata. It is not a result cache and does not store user data. Deployments should keep bundled ephemeris files immutable; routine file changes invalidate the cache and are rehashed.
- The dashboard's request duration includes authorization time. It is not a separate database query latency metric. CPU is cumulative process CPU time, not host utilization or a percentage.

## 7. Test and build status

- Full test suite: **649 passed, 0 failed** (646 baseline plus 3 added tests).
- Targeted calculation, backtest, and authorization tests: **49 passed, 0 failed**.
- TypeScript check (`npx tsc --noEmit`): **passed**.
- Production build (`npm run build`): **passed**, including Prisma Client generation and Next.js TypeScript/build steps. No migrations or SQL ran.
- `git diff --check`: **passed**.
- An existing KP dashboard test intentionally supplies a mocked `P1001` error to verify sanitized error handling; it does not represent a production database connection.

## 8. Remaining bottlenecks and risks

- No production workload, database query count, database latency, slow-route sample, cache rate, error rate, or historical monitoring data is available. These remain unverified, not zero.
- Chart performance remains dominated by calculation/native-engine work after removing repeated asset hashing.
- The KP benchmark uses a synthetic distribution with many independent profiles. Performance for unusually large event groups within a single profile/category should be measured with representative non-sensitive data.
- The ephemeris cache detects ordinary file replacement and modification through filesystem identity metadata. Production packaging should keep these assets immutable; environments requiring detection of content tampering that preserves all identity metadata should retain per-call hashing instead.
- Learning catalog pagination and server-wide performance telemetry are potential future work, but should be driven by measured growth and a bounded collection/retention design.

## 9. Recommended next steps

1. In a non-production environment, repeat the KP benchmark with representative synthetic distributions, including large single-profile groups, and verify exact output parity.
2. Keep ephemeris assets immutable in the deployment artifact and verify the integrity-cache invalidation behavior in the target runtime/filesystem.
3. If database latency, slow endpoints, cache rates, error rates, or historical metrics are required, add an explicitly bounded server-side collector with retention and privacy review before displaying those metrics.
4. Measure browser navigation and API timings under representative staging conditions; do not infer them from bundle sizes alone.
5. Consider learning catalog pagination only when catalog volume or measured response payloads justify an API/UX change.
6. Deploy only through the normal review and release process. This work made no database schema or production-data changes.
