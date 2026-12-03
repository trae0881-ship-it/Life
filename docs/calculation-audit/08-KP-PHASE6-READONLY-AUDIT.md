# LIFE KP Phase 6 - Read-Only Evidence Collection Readiness Audit

**Audit date:** 2026-12-02
**Scope:** Phase 4 and Phase 5 KP reference acquisition, import, approval, historical-event separation, dashboard status, and Rajpura privacy handling.
**Execution mode:** Read-only. No application code, datasets, customer reports, database records, prediction rules, or calculation algorithms were modified.

## Result Summary

| Check | Status | Evidence |
|---|---|---|
| Phase 5 runbook linked from Phase 4 guide | PASS | The Phase 4 guide has a cross-link at [06-KP-REFERENCE-ACQUISITION.md](/C:/Users/pc/Desktop/Life/docs/calculation-audit/06-KP-REFERENCE-ACQUISITION.md:61) to [07-KP-PHASE5-EVIDENCE-COLLECTION.md](/C:/Users/pc/Desktop/Life/docs/calculation-audit/07-KP-PHASE5-EVIDENCE-COLLECTION.md). |
| JSON and CSV templates available for download | PASS | The download allow-list is implemented in [kp-accuracy-dashboard.ts](/C:/Users/pc/Desktop/Life/src/server/kp-accuracy-dashboard.ts:47) and [super-admin-kp-accuracy-handler.ts](/C:/Users/pc/Desktop/Life/src/server/super-admin-kp-accuracy-handler.ts:31). Live handler probes returned HTTP 200 for both template downloads. |
| JSON and CSV templates preview successfully | PASS | Live preview probes parsed three profiles for both formats and reported all three as incomplete, unverified, and not persisted. |
| Missing-field validation | PASS | Missing/invalid fields are listed by [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:338). The 20-test KPI validation suite includes template preview coverage. |
| Duplicate-profile validation | PASS | Duplicate IDs are rejected in-file and against versioned IDs by [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:306) and [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:457). |
| Invalid birth dates, timezone, and coordinates | PASS, with a reference-date limitation | Birth dates use calendar validation and timezone/coordinates are checked in [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:121) and [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:140). Live probes rejected an impossible birth date, unknown timezone, latitude 91, and longitude 181. |
| Invalid calculation and Dasha date fields | FAIL | `isDate()` only calls `Date.parse()` and accepts some impossible calendar dates such as `2026-02-31`. It is used for reference calculation dates and Dasha boundaries in [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:120) and [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:242). Live probes accepted impossible reference and Dasha dates. |
| Calculation-setting validation | PASS | Imported fixtures require Krishnamurti ayanamsa, Placidus houses, and True Rahu/opposite Ketu in [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:166). Live mismatched-setting probes were rejected. |
| Imported records remain unapproved | PASS | Import validation rejects `verified: true` and review metadata in [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:186). Preview and approval handler responses set `persisted: false` in [super-admin-kp-accuracy-handler.ts](/C:/Users/pc/Desktop/Life/src/server/super-admin-kp-accuracy-handler.ts:59). |
| Prevent importer from approving own submission | FAIL | The approval action has no submitter identity or submitted-by field. The active Super Admin is always recorded as reviewer in [super-admin-kp-accuracy-handler.ts](/C:/Users/pc/Desktop/Life/src/server/super-admin-kp-accuracy-handler.ts:75). It does not compare uploader and reviewer IDs or maintain a review-request state. |
| Development and validation historical-event datasets separate | PASS | The datasets are separate files and the loader selects one by dataset in [kp-accuracy-dashboard.ts](/C:/Users/pc/Desktop/Life/src/server/kp-accuracy-dashboard.ts:33). Import validation requires the matching `dataset` value in [kp-backtest.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-backtest.ts:176). Versioned files were inspected and both contain zero events/coverage. |
| Dashboard status distinctions | PASS, with presentation gap | The dashboard has separate pending, incomplete, and benchmark statuses in [kp-benchmark.ts](/C:/Users/pc/Desktop/Life/src/calculation/kp-benchmark.ts:698) and separate comparison/backtesting/predictive statuses in [kp-accuracy-dashboard.ts](/C:/Users/pc/Desktop/Life/src/server/kp-accuracy-dashboard.ts:311). It clearly reports no source-reviewed fixtures and withheld metrics. However, there is no explicit named status for "No discrepancies found"; current verified, discrepancy-free comparisons render "compared within display precision." |
| Rajpura sweep not counted as nine reference profiles | PASS | The installed audit test asserts nine LIFE baselines but three-profile pending benchmark status in [kp-validation.test.mjs](/C:/Users/pc/Desktop/Life/tests/kp-validation.test.mjs:111) and [kp-validation.test.mjs](/C:/Users/pc/Desktop/Life/tests/kp-validation.test.mjs:451). |
| Private Rajpura data not public | PASS, review retained | Rajpura files are in `data/kp-validation/acquisition/`, not `public/`. Downloads use the fixed allow-list and require Super Admin authorization in [super-admin-kp-accuracy-handler.ts](/C:/Users/pc/Desktop/Life/src/server/super-admin-kp-accuracy-handler.ts:31). The public chart placeholder is only latitude/longitude guidance and no Rajpura identity, date, or birth time is exposed through public assets. |

## Files and Routes Inspected

- `docs/calculation-audit/06-KP-REFERENCE-ACQUISITION.md`
- `docs/calculation-audit/07-KP-PHASE5-EVIDENCE-COLLECTION.md`
- `public/kp-validation/reference-acquisition-template.json`
- `public/kp-validation/reference-acquisition-template.csv`
- `data/kp-validation/acquisition/rajpura-reference-comparison.json`
- `data/kp-validation/acquisition/rajpura-reference-comparison.csv`
- `data/kp-validation/acquisition/rajpura-birth-time-reliability.json`
- `data/kp-validation/reference-fixtures.json`
- `data/kp-validation/events-development.json`
- `data/kp-validation/events-validation.json`
- `src/calculation/kp-benchmark.ts`
- `src/calculation/kp-backtest.ts`
- `src/server/kp-accuracy-dashboard.ts`
- `src/server/super-admin-kp-accuracy-handler.ts`
- `src/app/api/super-admin/kp-accuracy/route.ts`
- `src/app/super-admin/kp-accuracy/page.tsx`
- `src/app/super-admin/kp-accuracy/KpAccuracyDashboard.tsx`
- `src/server/auth.ts`
- `src/app/ChartStudioWorkspace.tsx`
- `src/app/studio/page.tsx`
- `tests/kp-validation.test.mjs`
- Route: `GET/POST /api/super-admin/kp-accuracy`
- Route: `/super-admin/kp-accuracy`
- Public asset candidates: `public/kp-validation/*`

## Security and Workflow Gaps

1. **No technical separation of duties for approvals.** A single authorized Super Admin can upload data and approve it themselves. The code only requires source-review confirmation and notes. A production workflow should retain uploader identity and require a distinct reviewer before the reviewed result can be written or counted.

   Safe future implementation recommendation:
   - Add immutable import/review records such as `submissionId`, `submittedBy`, `submittedAt`, `reviewRequestedAt`, and `reviewedBy`.
   - Reject approval where `reviewedBy === submittedBy`.
   - Keep preview unpersisted, require a separate authenticated reviewer session, and only add reviewed fixtures through a guarded commit operation.
   - Add an audit log entry naming both identities and preserve the original source-evidence attachment/checksum.
   - Do not implement this enforcement as part of a read-only audit.

2. **Reference/Dasha date validation accepts impossible ISO dates.** This affects evidence quality but not current benchmark counts.

   Safe future implementation recommendation:
   - Validate strict ISO date/date-time strings and round-trip normalized values against the original calendar date.
   - Validate Dasha date ordering as well as calendar validity.
   - Add focused tests for impossible leap days and timezone-normalized boundary cases.

3. **Private acquisition files remain in repository storage.** They are not public via Next routes, but source-restricted birth data should be kept outside source control and served only when evidence actually exists. Current Rajpura packages contain LIFE baselines and no reference source evidence, not an independently verified chart.

4. **Dashboard ambiguity for discrepancy status.** "0 discrepancies" is meaningful only where one or more verified comparisons exist. The current no-fixture dashboard should continue to say "no comparison data" rather than "no discrepancies." It currently communicates this in text, but an explicit machine-readable/UI status would prevent misreading.

## Manual Actions Still Required

- Obtain permission and documentary or reported birth-time provenance for the Rajpura profile.
- Obtain genuine independent outputs for Rajpura and two additional consented or properly documented public profiles.
- Record software, exact version, calculation date, ayanamsa value, precision, node setting, source evidence, and Dasha date precision.
- Use a reviewer distinct from the person who prepares or submits each fixture.
- Add approved fixtures to `data/kp-validation/reference-fixtures.json` only after source and settings review.
- Collect and independently verify historical events and linked birth evidence in the development and validation datasets without tuning against validation events.
- Keep the no-evidence status unchanged until the above evidence exists.

## Test and Build Status

### Executed read-only checks

- Isolated [kp-validation.test.mjs](/C:/Users/pc/Desktop/Life/tests/kp-validation.test.mjs) suite: **20 passed, 0 failed**.
- Live download/preview handler probes:
  - JSON template: HTTP 200 download, HTTP 200 preview, 3 profiles, 3 incomplete, 0 verified, not persisted.
  - CSV template: HTTP 200 download, HTTP 200 preview, 3 profiles, 3 incomplete, 0 verified, not persisted.
  - Unauthorized Rajpura download: HTTP 403; the acquisition loader was not called.
- Live validation probes:
  - Rejected impossible birth date, unknown timezone, latitude out of range, longitude out of range, wrong ayanamsa, wrong house system, and wrong node mode.
  - Accepted `2026-02-31` as a reference calculation date and Dasha end date; this is the only field-validation defect found.

No full project suite or production build was run in this audit. No test passed claim is made beyond the isolated 20-test suite executed here.

## Recommended Next Milestone

**Evidence Intake Milestone:** Keep independent benchmarking and predictive validation at **PENDING** until genuine source-reviewed fixture records and a sufficient independently verified historical-event dataset exist.

Before counting evidence, fix or explicitly gate impossible reference/Dasha dates and add technical reviewer separation. The next safe implementation milestone should be:

1. Add strict reference/Dasha date validation.
2. Add server-side submitter/reviewer separation with immutable audit metadata.
3. Import the first genuine external fixture.
4. Have a different reviewer approve it.
5. Re-run isolated comparison tests and update the benchmark status only after the evidence is committed and reviewed.
