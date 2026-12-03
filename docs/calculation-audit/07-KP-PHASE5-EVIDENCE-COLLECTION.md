# LIFE KP Phase 5 — Operator Runbook and Evidence Report

**Evidence snapshot:** 2026-12-02  
**Independent benchmark:** **PENDING**  
**Historical backtesting:** **PENDING**  
**Predictive validation:** **PENDING**

This runbook uses the Phase 4 acquisition templates and Super Admin workflow. No external KP reference calculation or historical event was supplied or obtained for this snapshot. No reference value or event has been fabricated. The Rajpura LIFE output is a comparison baseline only, not external evidence.

## 1. Three collection cases

The three-profile acquisition template has blank slots; they are not populated profiles. Fill them only after the source and birth-data permissions/evidence are established.

| Case | Intended source | Current evidence | Collection gate |
|---|---|---|---|
| `rajpura-1997-04-27` | The supplied Rajpura profile, using the declared 05:45 local time | Date, time, place, coordinates, and timezone were supplied. Birth-time source and uncertainty are not documented. No external KP output or permission for sending this personal birth data to an external calculator is recorded. | Obtain the subject's permission for the planned reference processing and record the documentary or reported source of 05:45 before transmitting birth data. Keep 05:45 unchanged. The nine-time sweep is sensitivity analysis for this one profile, not nine independent reference profiles. |
| `profile-2` | A consented profile or a documented public example with an exact time and coordinates | No profile data or citation supplied. | For private data, document consent. For public data, cite a source that actually supports the date, exact time, and location; a public date without a verified birth time is insufficient. |
| `profile-3` | A second consented profile or a separate documented public example | No profile data or citation supplied. | Apply the same gate independently. Do not reuse the Rajpura sample times as additional people or substitute a celebrity chart with an unverified time. |

Use pseudonymous profile IDs in versioned fixtures. Keep consent records and source documents in an access-controlled location, not in the public directory or customer reports. The blank [three-profile JSON template](../../public/kp-validation/reference-acquisition-template.json) and [CSV template](../../public/kp-validation/reference-acquisition-template.csv) are worksheets, not evidence.

## 2. Obtain an independent KP calculation

### Select and qualify a source

Accept an established KP astrology application, an independently operated Swiss Ephemeris implementation, or another verifiable KP calculation system. Before entering any private birth data:

1. Confirm the profile is permitted for this processing and select a source operator who is not using LIFE's output as the reference.
2. Record the software/system name, exact version or build, operator, calculation date, and where the original output can be reviewed. Preserve the unedited export or screenshots in a restricted evidence location. Record a file checksum or controlled evidence ID if available.
3. Determine whether the implementation is independent of LIFE's calculation path. Merely using the application's own output, a copied LIFE report, or a second display of the same calculation is not independent evidence. Record the implementation/ephemeris basis where the source exposes it.
4. If practical, obtain a second independently operated result for the same profile. Keep each source's settings and output separate; do not average different configurations.

### Enter and record the profile

Enter the local birth date and time including seconds, timezone, latitude, longitude, and any source-reported coordinate convention. Record the timezone as an IANA zone and the selected UTC offset if a local wall time is ambiguous. Preserve the original input and the resolved offset; do not manually convert the birth time to UTC and then label it local.

From the reference application, explicitly select or record:

- KP / Krishnamurti ayanamsa, including the displayed numerical value and precision.
- Placidus house system.
- True or Mean Rahu, and how Ketu is represented.
- Tropical/sidereal mode and any other relevant coordinate options.
- Longitude display precision and Dasha date/time precision.
- The reference's timezone and date-boundary convention for Dasha output.

Do not assume these settings match LIFE. The current LIFE comparison fixture expects Krishnamurti, Placidus, True Rahu, and Ketu exactly opposite. If a source reports Lahiri, another house system, Mean Rahu, or another node convention, record the actual setting and the mismatch. Do not relabel or transform the result to make it pass. The current importer rejects incompatible settings; obtain a calculation with matching settings before importing it as a directly comparable fixture.

### Capture all requested values

Capture from the independent source—not from LIFE:

1. Tropical and sidereal longitude for Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn, Rahu, and Ketu.
2. For each planet, sign, nakshatra/star, Star Lord, Sub Lord, and Sub-Sub Lord.
3. Ascendant and all 12 Placidus cusp longitudes, with sign lord, Star Lord, Sub Lord, and Sub-Sub Lord.
4. Moon nakshatra/lord and Mahadasha balance at birth.
5. Timestamped Mahadasha, Bhukti, and Antara start/end values, with the source's date/time precision.

Keep the source's displayed precision. Do not fill missing lords or Dasha dates by copying LIFE output or by running the same LIFE calculation on the reference longitudes. If the external source cannot provide a required field, mark the capture incomplete and obtain that evidence from an independently operated source.

## 3. Rajpura birth-time evidence checklist

Classify the *source of the stated time*, separately from the numerical time itself:

| Classification | Evidence to record | Import/backtest handling |
|---|---|---|
| Documented | Record type, issuing institution, record date, exact time as printed, and a restricted citation or evidence ID | Mark confidence only to the precision the record supports. A document does not automatically establish second-level precision. |
| Family-reported | Informant relationship, when/how the time was recalled, whether it came from a contemporaneous record, and any stated range | Keep user-reported unless a reviewer checks independent evidence. Do not describe recollection as documented exact time. |
| Approximate | Stated interval or range, how it was estimated, and known rounding | Record approximate/interval confidence; do not rectify the time. Predictions depending on sensitive cusps remain uncertain. |
| Unknown | State that provenance or precision is unavailable; retain the supplied value only as a declared input | Do not infer a source or exactness from an existing chart, saved value, or sensitivity sweep. Keep it out of an exact-birth-time predictive denominator. |

For Rajpura, the **declared** value is 27 April 1997 at 05:45 in Asia/Kolkata, at 30.483997 N, 76.593948 E. The source and uncertainty interval are currently undocumented. An internal “exact” calculation setting is not documentary evidence. The 05:30–06:00 sensitivity samples do not establish that the real time lies in that interval. Keep the saved 05:45 input unchanged; do not rectify or overwrite it.

## 4. Historical event evidence collection

Collect only events that actually occurred. For each event, capture:

- Profile ID and category: first employment, career change, business start, education completion, marriage, property purchase, foreign travel, or major relocation.
- Actual event date or bounded date range and precision (day, month, or year); cite the record or informant supporting it.
- Birth data, birth-time confidence, and its source separately from the event evidence.
- Relevant KP houses and running Mahadasha/Bhukti/Antara only when these are supportable from the applicable source data. The event importer requires the three Dasha lords; if they are unknown, do not guess or use an unvalidated LIFE prediction to fill them. Keep the record in pending intake until the evidence is available.
- Verification status: `user-reported`, `unverified`, or `verified`, with source citations and reviewer notes where applicable.

Keep user-reported observations separate from independently reviewed facts. Review the birth record and event record separately. Do not mark an event verified merely because a person entered it or supplied a citation. Preserve the development and validation datasets separately. Freeze the prediction rules before adding to validation; never tune rules against validation events. Major relocation currently has no candidate-period mapping, so its inclusion does not create backtest support.

The event form stages records as user-reported and does not persist them. Use the Super Admin KP Accuracy Audit dashboard to preview and download the staged record; add reviewed records to the correct versioned dataset through code review. No event or coverage record is currently present.

## 5. Import, compare, and review

1. Prepare one profile fixture from the [template](../../public/kp-validation/reference-acquisition-template.json). For Rajpura, use the authorized [nine-time comparison package](../../data/kp-validation/acquisition/rajpura-reference-comparison.json) as a LIFE baseline worksheet only. Populate only the `reference` fields with genuine external values; leave `lifeBaseline` clearly identified as LIFE output.
2. Upload the JSON or CSV in the Super Admin-only **KP Accuracy Audit** dashboard. Do not set `reference.verified` to true. The preview should show required fields, source information, settings, checksum warnings, and duplicate profile IDs.
3. Check source name/version/date and compare the reported ayanamsa, house system, node mode, timezone, coordinates, precision, and source-evidence SHA-256 with the evidence file. Any mismatch is a recorded blocker, not a result to silently normalize.
4. For a complete fixture, inspect planet longitudes and all Lord chains; inspect all 12 cusps; compare Moon nakshatra and birth Dasha balance; then compare Mahadasha/Bhukti/Antara boundaries.
5. Record every mismatch with profile ID, source field/value, LIFE field/value, signed angular/date difference, reference precision, settings match, source evidence ID/checksum, and disposition. Angular comparisons wrap at 0°/360°; agreement is only “within displayed precision,” never exact when the reference is rounded. Do not change KP algorithms or prediction rules to eliminate a discrepancy.
6. Submit the selected complete fixture to the server-side review queue. Submission records the authenticated submitter and timestamps, immutable fixture payload and hash, source metadata, and source-evidence checksum. Preview remains unpersisted.
7. A **different authenticated Super Admin** must inspect the original output, settings, and checksum and approve or reject with review notes. Self-review is blocked, one terminal decision is allowed, and duplicate/replayed reviews are rejected. Submission and review decisions are recorded in an append-only audit log. Approval persists the reviewed fixture in the protected workflow store but does not count it in the benchmark.
8. Through normal code review, add the approved fixture to `data/kp-validation/reference-fixtures.json`. Only then is it included in the dashboard's verified comparison results. Repeat independently for the second and third profile. Do not count Rajpura's nine time samples as additional profile coverage.

The independent-review store requires the additive migration `20261203110000_kp_reference_review_workflow`. It is not applied automatically and must be applied through the separately approved migration process before using the persistent submission/review queue.

## 6. Evidence report — current snapshot

The values below come from the versioned validation datasets and KP administrator dashboard as of 2026-12-02. Zero discrepancies means **no comparison rows were available**, not agreement.

| Measure | Current value | Interpretation |
|---|---:|---|
| Reference profiles in versioned dataset | 0 / 3 required | No independent profile has been imported. |
| Approved reference profiles | 0 | No source-reviewed reference fixture exists. |
| Planetary references | 0 / 27; 27 missing | No nine-planet reference rows across the three-profile target. |
| Placidus cusp references | 0 / 36; 36 missing | No 12-cusp reference rows across the three-profile target. |
| Profiles missing Dasha references | 3 | No reference birth balance or Dasha periods are available. |
| Planet Sub Lord / Sub-Sub Lord agreement | Not evaluated | No comparison rows exist. |
| Cusp Star/Sub/Sub-Sub Lord agreement | Not evaluated | No comparison rows exist. |
| Dasha agreement | Not evaluated | No reference Dasha periods exist. |
| Outstanding measured discrepancies | 0 measured; not evaluated | There are no reviewed reference comparisons from which to detect discrepancies. |
| Development historical events | 0 | No user-reported or verified events. |
| Validation historical events | 0 | No validation events or verified coverage. |
| Independent benchmark / predictive validation | **PENDING / PENDING** | Neither threshold nor source-evidence requirement is met. |

No Rajpura or other profile was submitted to an external calculator during this phase. No consented additional profiles or documented public reference examples were supplied. The Rajpura sensitivity report remains internal LIFE output and cannot satisfy independent benchmarking. The previously recorded Phase 4 suite result was 608 passing tests; this document-only update does not claim a new calculation or validation result.

### Remaining evidence required

- Permission and birth-time provenance for Rajpura before external processing.
- Two additional consented profiles or fully documented public examples with exact enough birth data.
- Genuine reference outputs from at least one independently operated KP implementation, with settings, software/version, precision, and source evidence for every required field.
- Separate uploader/reviewer identities and source-review records for each approved fixture.
- Independently sourced, dated historical events and reviewed observation coverage before any backtest metric can be calculated.

Until these items are collected and reviewed, maintain the independent benchmark and predictive validation statuses as **PENDING**.
