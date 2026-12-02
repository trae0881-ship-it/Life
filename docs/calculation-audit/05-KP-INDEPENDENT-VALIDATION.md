# KP Independent Benchmark and Historical Validation

## Status

| Validation dimension | Status | Evidence |
|---|---|---|
| Internal calculation/testing | **Internally tested** | Focused KP unit, question, sensitivity, importer, comparison, and dashboard tests; see the executed commands in the final task report. |
| Independent reference benchmark | **Pending** | `data/kp-validation/reference-fixtures.json` is intentionally empty. No external reference values or source evidence were fabricated. |
| Historical backtesting | **Pending** | Development and validation event datasets are intentionally empty. |
| Predictive validation | **Pending** | No eligible verified event sample or evaluation denominator exists. No accuracy percentage is reported. |

These are separate statuses. A generated KP report is not evidence that an independent benchmark or a predictive test passed. The application marks runtime KP reports separately from these audit statuses.

## Independent reference import and comparison

The Super Admin-only dashboard at `/super-admin/kp-accuracy` previews fixture imports and presents comparisons from source-reviewed fixtures. The API is restricted to `SUPER_ADMIN`; ordinary customer reports do not contain this dashboard or its internal diagnostics.

Accepted fixture payloads are JSON (an array or `{ "fixtures": [...] }`) or CSV with `profileId,fixtureJson` columns. Each complete profile must include:

- Profile ID, local birth date and time **including seconds**, IANA timezone, latitude, and longitude. An explicit selected UTC offset is also required when a local time occurs twice during a timezone transition; nonexistent or unresolved ambiguous wall times are rejected.
- Reference software and version, calculation date, Krishnamurti ayanamsa and value, Placidus, True Rahu/opposite Ketu, source evidence, and longitude/date display precision.
- Tropical and sidereal longitude plus sign, nakshatra, star lord, sub lord, and sub-sub lord for all nine planets.
- Ascendant and all 12 cusps with sign lord, star lord, sub lord, and sub-sub lord.
- Moon nakshatra, birth Mahadasha balance, and timestamped Mahadasha/Bhukti/Antara boundaries.

The importer rejects incomplete records and any imported claim that is already verified. Previewing a file never persists it or marks a source reviewed. A fixture becomes verified only after a reviewer inspects the cited external output and records reviewer, date, and notes in a versioned fixture. The checked-in fixture file remains empty until such evidence is supplied and reviewed.

Comparisons report tropical and sidereal planet longitude, ayanamsa, ascendant, all cusp longitudes, lord agreements, Moon nakshatra, birth balance, and Dasha boundaries. Angular differences are signed and wrapped over 0°/360°. Agreement uses half of the source's last displayed unit (for example, 0.5° for whole degrees, 1/120° for whole minutes, or 1/7200° for whole seconds). The dashboard says **within reference rounding**, never exact, when the source is rounded. A profile counts as compared only after its source is reviewed; three complete profiles are required for an overall benchmark status. A comparison outside the source-precision tolerance is recorded as a discrepancy, not auto-corrected.

No application's own Swiss Ephemeris output is accepted as an independent reference. The reference source must identify the software/version and configuration. A Swiss-derived reference is not sufficient by itself if it merely repeats LIFE's calculation path/settings without an independent implementation or independently operated calculation.

## Historical event data and backtest method

`data/kp-validation/events-development.json` and `events-validation.json` are separate, versioned datasets. Both are currently empty. Event imports accept JSON or CSV rows of `recordType,payloadJson`, where `recordType` is `event` or `coverage`. Every event requires birth data with seconds and timezone, category, actual date range and precision, birth-time confidence, source evidence and status, relevant KP houses, and running Mahadasha/Bhukti/Antara.

User-reported or unverified events remain distinct from verified events. Birth data, event facts, and observation coverage each require separate review metadata; an uploaded event or coverage record cannot self-assert verification. Event birth records use the same local-time/timezone resolver and may include a selected UTC offset when a local time occurs twice. Coverage also lists the event categories for which the reviewer confirms that the historical record is complete. A verified event outside reviewed coverage is excluded and blocks the metric.

The validation evaluator does not tune rules. Its fixed event-category mappings reuse the KP report's topic-house and key-cusp rules: education (4/5/9; cusps 4/5), first job/career change (2/6/10/11; cusps 6/10), business start (2/7/10/11; cusps 7/10), marriage (2/7/11; cusp 7), property purchase (4/11/12; cusp 4), and foreign travel (3/9/12; cusps 9/12). Events whose recorded relevant houses do not match that fixed category rule are excluded and block metrics. Major relocation currently has no candidate mapping and blocks predictive metrics if included in reviewed coverage. Candidate Mahadasha/Bhukti/Antara windows are generated by the same configured cusp-sub-lord plus three-Dasha-lord rule used by the KP report; no extra periods are invented. Windows are evaluated only when wholly inside reviewed profile/category coverage.

Performance metrics remain suppressed unless there are at least 10 day-precision verified events with independently verified exact birth times across at least 3 profiles, all verified events fall inside category-matched reviewed coverage, supported category rules exist, candidate calculations succeed, and at least one evidence-sufficient candidate period exists. Approximate/uncertain birth times and non-day event dates are shown as uncertain, not included in the performance denominator. The displayed measures are:

- **Event detection:** detected eligible events / eligible events.
- **Dasha-window identification:** events whose Mahadasha, Bhukti, and Antara all match / eligible events.
- **False-positive periods:** evidence-sufficient candidate windows without an overlapping event / evidence-sufficient candidate windows, limited to reviewed coverage.
- **Prediction coverage:** eligible events / all verified events.

An empty candidate set has no false-positive-rate denominator and therefore cannot produce a percentage. Generated predictions are never event ground truth. These thresholds are an explicit engineering gate, not a claim that ten events establish scientific validity.

## Rajpura 11-time sensitivity results

Input: AMRENDRA KUMAR PAAL, 27 April 1997, Rajpura, 30.483997 N, 76.593948 E, Asia/Kolkata. Original birth time remains 05:45; no rectification was performed. Each row is a separate LIFE calculation with Krishnamurti ayanamsa, Placidus cusps, True Rahu, and opposite Ketu. UTC is local time minus 05:30. Longitudes below are displayed to six decimals; calculations retain full precision. `Hn longitude star/sub/sub-sub` covers every cusp.

| Local time | UTC | Ascendant | KP Moon / birth Dasha | H1–H12 cusp longitude and lord chain |
|---|---|---:|---|---|
| 05:30 | 00:00Z | 7.037769° | 243.152030° Mula; Ketu, 5.345184y | H1 7.037769 Ketu/Rahu/Venus; H2 38.497007 Sun/Venus/Mars; H3 63.094881 Mars/Venus/Sun; H4 86.253679 Jupiter/Ketu/Jupiter; H5 112.176844 Mercury/Sun/Venus; H6 145.294025 Venus/Mercury/Rahu; H7 187.037769 Rahu/Rahu/Jupiter; H8 218.497007 Saturn/Venus/Sun; H9 243.094881 Ketu/Sun/Mars; H10 266.253679 Venus/Ketu/Rahu; H11 292.176844 Moon/Venus/Saturn; H12 325.294025 Jupiter/Mercury/Jupiter |
| 05:35 | 00:05Z | 8.721740° | 243.198976° Mula; Ketu, 5.320538y | H1 8.721740 Ketu/Jupiter/Venus; H2 39.803078 Sun/Venus/Mercury; H3 64.250381 Mars/Venus/Saturn; H4 87.430361 Jupiter/Venus/Rahu; H5 113.528931 Mercury/Mars/Jupiter; H6 146.927920 Sun/Sun/Jupiter; H7 188.721740 Rahu/Jupiter/Jupiter; H8 219.803078 Saturn/Venus/Saturn; H9 244.250381 Ketu/Moon/Saturn; H10 267.430361 Sun/Moon/Mars; H11 293.528931 Mars/Mars/Jupiter; H12 326.927920 Jupiter/Venus/Sun |
| 05:40 | 00:10Z | 10.390879° | 243.245924° Mula; Ketu, 5.295890y | H1 10.390879 Ketu/Saturn/Venus; H2 41.099759 Moon/Moon/Sun; H3 65.403338 Mars/Sun/Mercury; H4 88.610033 Jupiter/Venus/Mercury; H5 114.888296 Mercury/Rahu/Saturn; H6 148.565425 Sun/Mars/Rahu; H7 190.390879 Rahu/Jupiter/Rahu; H8 221.099759 Saturn/Moon/Mars; H9 245.403338 Ketu/Mars/Venus; H10 268.610033 Sun/Mars/Jupiter; H11 294.888296 Mars/Rahu/Saturn; H12 328.565425 Jupiter/Venus/Mercury |
| 05:43 | 00:13Z | 11.385107° | 243.274094° Mula; Ketu, 5.281101y | H1 11.385107 Ketu/Saturn/Jupiter; H2 41.873344 Moon/Mars/Moon; H3 66.093969 Mars/Moon/Saturn; H4 89.319332 Jupiter/Sun/Ketu; H5 115.707395 Mercury/Rahu/Venus; H6 149.549406 Sun/Rahu/Jupiter; H7 191.385107 Rahu/Saturn/Venus; H8 221.873344 Saturn/Moon/Venus; H9 246.093969 Ketu/Rahu/Jupiter; H10 269.319332 Sun/Rahu/Rahu; H11 295.707395 Mars/Rahu/Venus; H12 329.549406 Jupiter/Moon/Mars |
| 05:44 | 00:14Z | 11.715293° | 243.283484° Mula; Ketu, 5.276171y | H1 11.715293 Ketu/Mercury/Ketu; H2 42.130477 Moon/Rahu/Rahu; H3 66.323998 Mars/Moon/Mercury; H4 89.556020 Jupiter/Moon/Mars; H5 115.981007 Mercury/Rahu/Moon; H6 149.877617 Sun/Rahu/Saturn; H7 191.715293 Rahu/Saturn/Moon; H8 222.130477 Saturn/Mars/Mars; H9 246.323998 Ketu/Rahu/Saturn; H10 269.556020 Sun/Rahu/Jupiter; H11 295.981007 Mars/Rahu/Moon; H12 329.877617 Jupiter/Moon/Jupiter |
| 05:45 | 00:15Z | 12.044864° | 243.292874° Mula; Ketu, 5.271241y | H1 12.044864 Ketu/Mercury/Venus; H2 42.387250 Moon/Rahu/Jupiter; H3 66.553939 Mars/Moon/Venus; H4 89.792838 Jupiter/Moon/Jupiter; H5 116.254907 Mercury/Jupiter/Jupiter; H6 150.205927 Sun/Rahu/Mercury; H7 192.044864 Rahu/Saturn/Rahu; H8 222.387250 Saturn/Mars/Saturn; H9 246.553939 Ketu/Rahu/Mercury; H10 269.792838 Sun/Rahu/Saturn; H11 296.254907 Mars/Jupiter/Jupiter; H12 330.205927 Jupiter/Moon/Mercury |
| 05:46 | 00:16Z | 12.373818° | 243.302265° Mula; Ketu, 5.266311y | H1 12.373818 Ketu/Mercury/Moon; H2 42.643663 Moon/Rahu/Saturn; H3 66.783793 Rahu/Rahu/Rahu; H4 90.029787 Jupiter/Moon/Saturn; H5 116.529095 Mercury/Jupiter/Saturn; H6 150.534332 Sun/Rahu/Venus; H7 192.373818 Rahu/Saturn/Jupiter; H8 222.643663 Saturn/Mars/Ketu; H9 246.783793 Ketu/Rahu/Ketu; H10 270.029787 Sun/Rahu/Saturn; H11 296.529095 Mars/Jupiter/Saturn; H12 330.534332 Jupiter/Moon/Sun |
| 05:47 | 00:17Z | 12.702153° | 243.311655° Mula; Ketu, 5.261381y | H1 12.702153 Ketu/Mercury/Rahu; H2 42.899719 Moon/Rahu/Mercury; H3 67.013561 Rahu/Rahu/Jupiter; H4 90.266868 Jupiter/Moon/Ketu; H5 116.803571 Mercury/Jupiter/Mercury; H6 150.862828 Sun/Rahu/Sun; H7 192.702153 Rahu/Mercury/Mercury; H8 222.899719 Saturn/Rahu/Rahu; H9 247.013561 Ketu/Rahu/Venus; H10 270.266868 Sun/Rahu/Mercury; H11 296.803571 Mars/Jupiter/Mercury; H12 330.862828 Jupiter/Mars/Saturn |
| 05:50 | 00:20Z | 13.683427° | 243.339827° Mula; Ketu, 5.246591y | H1 13.683427 Venus/Venus/Venus; H2 43.665755 Moon/Rahu/Moon; H3 67.702371 Rahu/Rahu/Mercury; H4 90.978911 Jupiter/Mars/Mercury; H5 117.628719 Mercury/Jupiter/Rahu; H6 151.848802 Sun/Jupiter/Mercury; H7 193.683427 Rahu/Mercury/Rahu; H8 223.665755 Saturn/Rahu/Saturn; H9 247.702371 Ketu/Jupiter/Jupiter; H10 270.978911 Sun/Rahu/Moon; H11 297.628719 Mars/Jupiter/Rahu; H12 331.848802 Jupiter/Rahu/Jupiter |
| 05:55 | 00:25Z | 15.306351° | 243.386782° Mula; Ketu, 5.221939y | H1 15.306351 Venus/Venus/Mercury; H2 44.935485 Moon/Jupiter/Venus; H3 68.848821 Rahu/Jupiter/Jupiter; H4 92.168386 Jupiter/Rahu/Saturn; H5 119.009670 Mercury/Saturn/Sun; H6 153.493414 Sun/Saturn/Mercury; H7 195.306351 Rahu/Venus/Venus; H8 224.935485 Saturn/Jupiter/Jupiter; H9 248.848821 Ketu/Jupiter/Moon; H10 272.168386 Sun/Jupiter/Venus; H11 299.009670 Mars/Saturn/Sun; H12 333.493414 Saturn/Saturn/Saturn |
| 06:00 | 00:30Z | 16.913473° | 243.433740° Mula; Ketu, 5.197286y | H1 16.913473 Venus/Moon/Mercury; H2 46.196657 Moon/Saturn/Mercury; H3 69.993474 Rahu/Jupiter/Moon; H4 93.361390 Saturn/Saturn/Saturn; H5 120.397684 Ketu/Ketu/Rahu; H6 155.139122 Sun/Mercury/Mercury; H7 196.913473 Rahu/Venus/Saturn; H8 226.196657 Saturn/Jupiter/Moon; H9 249.993474 Ketu/Saturn/Ketu; H10 273.361390 Sun/Saturn/Mercury; H11 300.397684 Mars/Mercury/Venus; H12 335.139122 Saturn/Saturn/Rahu |

The Ascendant moves **9.875704°** from 05:30 to 06:00. Cusp movement ranges from 6.898593° (H3/H9) to 9.875704° (H1/H7). Across these 11 sampled times, **every cusp sub lord and every cusp sub-sub lord changes**. The topic cusps H2 (finance), H6/H10 (career), and H7 (marriage/business) are therefore birth-time-sensitive throughout this sampled interval; no cusp sub/sub-sub result is stable across all samples. This is sample-based evidence, not a continuous boundary proof.

The Moon remains in Mula and Ketu remains the birth Mahadasha lord. Birth balance ranges from 5.345184y to 5.197286y, a change of about **54.0 days**. At the fixed instant 2026-03-01T00:00Z, Sun/Saturn is the current Mahadasha/Bhukti across all profiles, but the Antara is Mars for 05:30 and 05:35 and Rahu for 05:40–06:00. Thus Mahadasha/Bhukti are stable at that instant while the Antara is birth-time-sensitive.

### Why Rajpura currently has no qualifying periods

This is a LIFE-only rule audit at 2026-03-01T00:00Z, not independent prediction evidence:

- **Career, finance, and marriage:** the required key-cusp sub-lord connections are present, and topic significators exist, but no next-five-year Mahadasha/Bhukti/Antara has all three lords connected to the topic houses. Conclusion: `no-qualifying-period`, reason `three-lord-rule-not-met`.
- **Business:** cusp 10 sub lord Rahu signifies houses 1, 3, 4, 6, and 12, none of which is a configured business topic house (2, 7, 10, 11). The required key-cusp gate therefore fails before Dasha intersection. Conclusion: `no-qualifying-period`, reason `key-cusp-rule-not-met`.

The career/finance/marriage rule may be restrictive, but there is no verified validation set to determine whether it is overly restrictive. No rule was relaxed to force positive periods. These conclusions mean only that the configured rule found no period; they are not negative event indications.

## Dashboard and remaining evidence

The new Super Admin dashboard reports imported and source-reviewed fixture counts, per-profile comparison summaries, sub-lord agreement, Dasha comparison, reviewed event counts, generated validation candidates, candidate calculation failures, outstanding discrepancies, and separate internal/independent/historical/predictive statuses. It does not expose customer diagnostics. Uploaded JSON/CSV is preview-only; imports do not modify production or versioned data automatically.

The local suite exercises the existing 34-question prompt set against saved chart objects, verifies correct cusps/significators/Dasha evidence and missing-data behavior, and rejects unsupported event-date claims. Once a fixture is source-reviewed and all its reference comparisons are within precision, the dashboard also runs those 34 prompts on the corresponding benchmark-linked LIFE chart and checks chart identity, requested cusp, significators, Dasha, sensitivity, limitations, and rule rationale. This does not independently validate astrological interpretation because the fixture contains calculation outputs, not authoritative question answers. No qualifying imported profile exists today, so no benchmark-linked question run has occurred and that status remains pending.

Independent longitude/cusp differences, external KP ayanamsa agreement, external subdivision/Dasha agreement, verified historical events, backtest results, and predictive accuracy remain unavailable. Until reviewed independent references and historical events are supplied, the KP accuracy audit remains **INCOMPLETE**.
