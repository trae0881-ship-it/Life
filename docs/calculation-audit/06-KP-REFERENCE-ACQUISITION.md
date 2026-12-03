# KP Reference Acquisition and Birth-Time Reliability

## Status and scope

The independent KP benchmark remains **PENDING**. No external reference values or historical events are bundled or inferred. The acquisition package contains three blank profile slots. Rajpura comparison files contain LIFE-generated baselines only; those values are not independent evidence. Existing KP calculation, prediction, and customer-report algorithms are unchanged.

The Rajpura baseline includes the requested local times: 05:30, 05:40, 05:43, 05:44, 05:45, 05:46, 05:47, 05:50, and 06:00 on 27 April 1997 in Asia/Kolkata at 30.483997 N, 76.593948 E. It does not update the recorded 05:45 birth time.

## Acquisition downloads

The Super Admin-only **KP Accuracy Audit** dashboard provides:

- Public, PII-free three-profile JSON and CSV templates at `public/kp-validation/reference-acquisition-template.json` and `.csv`.
- Rajpura comparison JSON/CSV and the birth-time reliability report through authenticated download actions. These files are stored under `data/kp-validation/acquisition/` and are not directly served from the public directory.

The CSV templates use the existing importer format: `profileId,fixtureJson`. Each `fixtureJson` cell contains one complete JSON object. JSON is easier to edit for nested planet, cusp, and Dasha data.

Populate the independent `reference` fields, not Rajpura's `lifeBaseline`. For every profile capture:

1. Local date, local time **including seconds**, IANA timezone, latitude, longitude, and selected UTC offset if a local time is ambiguous.
2. Reference software, version, calculation date, Krishnamurti ayanamsa and value, Placidus, True Rahu/opposite Ketu, source precision, and source evidence/citation.
3. Tropical and sidereal longitude plus sign, nakshatra, star lord, sub lord, and sub-sub lord for all nine planets.
4. Ascendant and all 12 cusp longitudes with sign lord, star lord, sub lord, and sub-sub lord.
5. Moon nakshatra, birth Mahadasha balance, and timestamped Mahadasha/Bhukti/Antara boundaries to compare.

For each cited external source output, calculate its SHA-256 checksum (for example, `Get-FileHash -Algorithm SHA256 <source-file>`) and enter the 64-character hexadecimal value in `reference.sourceEvidence.sha256`. The reviewer must compare the checksum against the original evidence file.

Do not fill missing values with zero or copy LIFE baseline values into the reference fields. The expected calculation settings are fixed to KP Krishnamurti ayanamsa, Placidus houses, and True Rahu with Ketu exactly opposite. Ayanamsa value and source precision must come from the reference output.

## Import, preview, and approval

1. Sign in as a Super Admin and open **KP Accuracy Audit**.
2. Select the reference, development-event, or validation-event collection and upload a JSON/CSV file. Reference templates may be incomplete: the preview lists missing/invalid fields, source information, settings, and duplicate profile IDs. Incomplete fixtures cannot be compared or approved.
3. A complete unverified reference may be compared against LIFE for preview. The preview is not persisted and is not included in dashboard benchmark counts.
4. Submit the selected complete reference to the independent-review queue. The server records the authenticated submitter, submission and review-request timestamps, immutable fixture payload, payload SHA-256, source metadata, and source-evidence SHA-256. Client-supplied identity fields are ignored.
5. A different authenticated Super Admin inspects the original source output, settings, checksum, and fixture values in the protected review queue. They approve or reject with review notes. Self-review is blocked in application logic and by a database constraint. Each submission permits exactly one terminal decision; retries and duplicate fixture submissions are rejected.
6. Submission and review actions are recorded in the append-only KP reference review audit log. Approval persists the reviewed fixture in the protected workflow store and returns a download; it does not add the fixture to `data/kp-validation/reference-fixtures.json` or change the benchmark status.
7. Through normal code review, add the approved fixture to `data/kp-validation/reference-fixtures.json`. The dashboard then validates it and reports differences using the reference's displayed precision. It never labels rounded output as exact agreement.

The database workflow requires the additive migration `20261203110000_kp_reference_review_workflow`. It has not been applied by this implementation task; run it only through the separately approved deployment/migration process.

An import cannot assert `verified: true` or supply review metadata. Duplicate identifiers already in the versioned dataset are blocked from approval. An approved download is not considered independently benchmarked until it is added to the versioned dataset and compared.

## Birth Time Reliability

The administrator dashboard and its authenticated JSON export show all nine Rajpura sample times, Ascendant movement, all 12 cusp longitude ranges and observed Sub/Sub-Sub Lords, Moon Nakshatra, birth Mahadasha, birth-balance spread, and LIFE rule conclusions at the fixed audit instant `2026-12-02T00:00:00Z`.

The supplied profile does not document the source of the birth time or a numeric uncertainty interval. The sensitivity sweep is **not** an estimate of actual birth-time uncertainty. It does not rectify or overwrite the declared 05:45 time. Topic entries identify sampled calculation sensitivity, not event likelihood; conclusions are rule outputs, not predictive validation.

## Historical event collection

The Super Admin event form captures profile and birth details, actual event date/range and precision, birth-time confidence, event category, relevant houses, running Mahadasha/Bhukti/Antara, and separate birth/event source citations. Form entries are always staged as `user-reported` and can be downloaded after preview. They are never automatically verified or saved.

For source review, upload or preview the staged record, inspect both the birth-data and event evidence, record notes, and use the explicit approval action to download a reviewed dataset. Development and validation remain separate. Use the validation set only after rules are frozen; do not tune the engine against it. Event and coverage records must be added to their corresponding versioned dataset through review. No event or coverage is currently supplied, and no predictive percentages are available.

## Current evidence

| Area | Current status |
|---|---|
| Internal KP tests | Tracked separately by the test suite |
| Independent reference benchmark | **Pending**; no external source-reviewed fixtures |
| Historical backtesting | **Pending**; event datasets remain empty |
| Predictive validation | **Pending**; no valid event denominator |

Neither the acquisition template nor the Rajpura LIFE baseline changes these statuses.

For the step-by-step source qualification, three collection cases, birth-time evidence checklist, reviewer separation, and current evidence counts, see the [Phase 5 operator runbook and report](./07-KP-PHASE5-EVIDENCE-COLLECTION.md).
