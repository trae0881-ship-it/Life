# KP Astrology Calculation Audit

## Audit status

**INCOMPLETE — internal implementation checks pass, but acceptance-level independent KP validation has not been performed.**

There are no independently generated KP-mode golden vectors for three birth profiles and no verified historical events. The Phase 3 import/comparison and separate development/validation dataset infrastructure is present, but its reference and event files are empty. Consequently, planetary/cusp differences against an independent KP reference, historical backtest accuracy, and predictive accuracy are **not available**. Internal consistency checks and Swiss/JPL tropical fixtures do not satisfy that requirement. Do not describe this audit as complete or the predictions as validated.

Phase 3 import/comparison methodology, dashboard status, Rajpura 11-time sensitivity results, and current prediction-gate diagnosis are documented in [05-KP-INDEPENDENT-VALIDATION.md](./05-KP-INDEPENDENT-VALIDATION.md).

## Calculation pipeline and settings

KP is calculated by `src/calculation/chart.ts` and `src/calculation/kp.ts`, independently of the selected general-chart ayanamsa, house system, and node mode:

- Input wall time is resolved with the IANA timezone and selected UTC offset; seconds are preserved. For the supplied Rajpura profile, `1997-04-27 05:45:00 Asia/Kolkata` resolves to `1997-04-27T00:15:00.000Z` at `+05:30`.
- Latitude/longitude are user supplied: `30.483997`, `76.593948`. They have not been independently checked against a birth record.
- Swiss Ephemeris `@swisseph/node 1.4.0` and bundled, manifest-checked local ephemeris assets are used. Planet positions are geocentric apparent ecliptic positions; UTC-derived Julian Day is passed to `calc_ut` as a UT1 approximation without a DUT1 correction. The binding does not expose the applied Delta T value.
- KP sets `SiderealMode.Krishnamurti` and uses the resulting KP ayanamsa for both sidereal planetary longitudes and the tropical Placidus cusps. It does not use Lahiri positions for KP.
- KP cusps are Placidus cusps converted with that same KP ayanamsa. If Placidus fails (including polar cases), KP is unavailable with an explicit reason; there is no substitute house system.
- Rahu uses Swiss `LunarPoint.TrueNode`. Ketu is exactly 180° opposite and shares Rahu's calculated motion. Retrograde follows signed longitude speed.
- Longitudes and subdivision comparisons use full JavaScript double precision; displayed DMS seconds are rounded to microarcseconds and capped below 60 to avoid invalid `60″` output. Displayed tables use six decimal degrees.

For the supplied profile at `05:45`, Swiss reports a KP ayanamsa of **23.72218553478811°**. As an internal consistency check, tropical Sun longitude minus KP sidereal Sun longitude is the same value to floating-point tolerance. This is not an independent ayanamsa comparison: both values use the same Swiss calculation.

## Rajpura KP planetary positions at 05:45

| Body | Sidereal longitude | Sign / sign lord | Nakshatra / star lord | Sub | Sub-sub | House | Signified houses |
|---|---:|---|---|---|---|---:|---|
| Sun | 13.064497599° (13°03′52.191″) | Aries / Mars | Ashwini / Ketu | Mercury | Saturn | 1 | 1, 12 |
| Moon | 243.292874028° (3°17′34.347″) | Sagittarius / Jupiter | Mula / Ketu | Sun | Jupiter | 8 | 5, 8, 12 |
| Mars | 143.019957827° (23°01′11.848″) | Leo / Sun | Purva Phalguni / Venus | Saturn | Sun | 5 | 1, 2, 5, 7, 8 |
| Mercury | 10.473748451° (10°28′25.494″) | Aries / Mars | Ashwini / Ketu | Saturn | Sun | 12 | 3, 4, 6, 12 |
| Jupiter | 295.294297851° (25°17′39.472″) | Capricorn / Saturn | Dhanishta / Mars | Rahu | Ketu | 10 | 1, 5, 8, 9, 10, 12 |
| Venus | 19.381563792° (19°22′53.630″) | Aries / Mars | Bharani / Venus | Rahu | Ketu | 1 | 1, 2, 7 |
| Saturn | 349.863967162° (19°51′50.282″) | Pisces / Jupiter | Revati / Mercury | Venus | Moon | 12 | 3, 4, 6, 11, 12 |
| Rahu (true) | 154.335590878° (4°20′08.127″) | Virgo / Mercury | Uttara Phalguni / Sun | Saturn | Moon | 6 | 1, 3, 4, 6, 12 |
| Ketu (opposite true node) | 334.335590878° (4°20′08.127″) | Pisces / Jupiter | Uttara Bhadrapada / Saturn | Saturn | Venus | 12 | 9, 10, 11, 12 |

`significationEvidence` records the related planet and applicable rule for each planet/house link. The implemented rules are occupation, ownership, houses occupied/owned by the star lord, and (for nodes) houses occupied/owned by the sign dispositor. Conjunction and aspect associations are not implemented. No universal strong/weak score is assigned.

## Rajpura Placidus KP cusps at 05:45

| Cusp | Longitude | DMS within sign | Sign / sign lord | Nakshatra / star lord | Sub | Sub-sub | Signified by |
|---:|---:|---|---|---|---|---|---|
| 1 | 12.044864129° | 12°02′41.511″ | Aries / Mars | Ashwini / Ketu | Mercury | Venus | Sun, Mars, Jupiter, Venus, Rahu |
| 2 | 42.387249914° | 12°23′14.100″ | Taurus / Venus | Rohini / Moon | Rahu | Jupiter | Mars, Venus |
| 3 | 66.553938642° | 6°33′14.179″ | Gemini / Mercury | Mrigashira / Mars | Moon | Venus | Mercury, Saturn, Rahu |
| 4 | 89.792837962° | 29°47′34.217″ | Gemini / Mercury | Punarvasu / Jupiter | Moon | Jupiter | Mercury, Saturn, Rahu |
| 5 | 116.254906896° | 26°15′17.665″ | Cancer / Moon | Ashlesha / Mercury | Jupiter | Jupiter | Moon, Mars, Jupiter |
| 6 | 150.205926859° | 0°12′21.337″ | Virgo / Mercury | Uttara Phalguni / Sun | Rahu | Mercury | Mercury, Saturn, Rahu |
| 7 | 192.044864129° | 12°02′41.511″ | Libra / Venus | Swati / Rahu | Saturn | Rahu | Mars, Venus |
| 8 | 222.387249914° | 12°23′14.100″ | Scorpio / Mars | Anuradha / Saturn | Mars | Saturn | Moon, Mars, Jupiter |
| 9 | 246.553938642° | 6°33′14.179″ | Sagittarius / Jupiter | Mula / Ketu | Rahu | Mercury | Jupiter, Ketu |
| 10 | 269.792837962° | 29°47′34.217″ | Sagittarius / Jupiter | Uttara Ashadha / Sun | Rahu | Saturn | Jupiter, Ketu |
| 11 | 296.254906896° | 26°15′17.665″ | Capricorn / Saturn | Dhanishta / Mars | Jupiter | Jupiter | Saturn, Ketu |
| 12 | 330.205926859° | 0°12′21.337″ | Pisces / Jupiter | Purva Bhadrapada / Jupiter | Moon | Mercury | Sun, Moon, Mercury, Jupiter, Saturn, Rahu, Ketu |

The cusp order check rejects duplicate/invalid circular ordering rather than silently accepting a sequence spanning multiple zodiac revolutions. Unit tests cover invalid cusp order; Placidus failure at high latitude is explicitly surfaced.

## Subdivision and boundary validation

KP uses the nine-lord Vimshottari sequence with weights `[7,20,6,10,7,18,16,19,17]`, total 120 years. Each nakshatra is split proportionally from its star lord; each sub is split proportionally from its own lord. Intervals are start-inclusive/end-exclusive. Exact comparison uses absolute boundaries without an epsilon; wrapping an already normalized longitude preserves its representable value.

Tests cover immediately-before, exact, and immediately-after representable values for:

- 216 internal sub boundaries (8 per each of 27 nakshatras);
- 1,944 internal sub-sub boundaries (8 per each of 9 subs in each of 27 nakshatras);
- KP Vimshottari nakshatra boundaries; and
- DMS immediately before a sign boundary.

These are mathematical/unit checks against the implemented proportional rule, not external golden vectors.

## KP Vimshottari and dates

KP Vimshottari is calculated from the **KP Moon longitude**, not the general chart's selected-ayanamsa Moon. The selected-chart Dasha remains unchanged. KP Dasha uses the existing 365.2425-day year convention, proportional birth balance, Mahadasha > Bhukti > Antara hierarchy, ISO UTC timestamps, and end-exclusive intervals. The final child boundary is pinned to its parent end to prevent accumulated floating-point drift. Strict nakshatra boundary handling is enabled only for the KP Dasha call.

At 05:45:

- KP Moon: `243.292874028°`, Mula, pada 1;
- birth Mahadasha: Ketu; balance: `5.271241135` years;
- at the report-generation instant `2026-12-02`, current KP period: Sun / Mercury / Rahu, `2026-11-12T09:37:44.549Z` to `2026-12-28T23:16:15.929Z`.

The output is repeatable for the same birth data/settings. The report-generation timestamp is not part of the deterministic calculation hash.

## Birth Time Sensitivity Report

The supplied Rajpura birth data was independently recalculated at 05:40, 05:43, 05:44, 05:45, 05:46, 05:47, and 05:50 local time. Each chart used its own UTC conversion; KP settings remained Krishnamurti / Placidus / True Node. Original birth details were not changed or rectified. These are separate calculations using the same engine, not independent reference calculations.

| Local time | UTC | Ascendant / H1 longitude | KP ayanamsa |
|---|---|---:|---:|
| 05:40 | 00:10Z | 10.390879° | 23.722185343° |
| 05:43 | 00:13Z | 11.385107° | 23.722185458° |
| 05:44 | 00:14Z | 11.715293° | 23.722185496° |
| 05:45 | 00:15Z | 12.044864° | 23.722185535° |
| 05:46 | 00:16Z | 12.373818° | 23.722185573° |
| 05:47 | 00:17Z | 12.702153° | 23.722185611° |
| 05:50 | 00:20Z | 13.683427° | 23.722185727° |

Each cusp entry below is `longitude°:star lord/sub lord/sub-sub lord`; entries are H1 through H12.

| Time | H1–H12 KP cusp results |
|---|---|
| 05:40 | 10.390879:Ketu/Saturn/Venus · 41.099759:Moon/Moon/Sun · 65.403338:Mars/Sun/Mercury · 88.610033:Jupiter/Venus/Mercury · 114.888296:Mercury/Rahu/Saturn · 148.565425:Sun/Mars/Rahu · 190.390879:Rahu/Jupiter/Rahu · 221.099759:Saturn/Moon/Mars · 245.403338:Ketu/Mars/Venus · 268.610033:Sun/Mars/Jupiter · 294.888296:Mars/Rahu/Saturn · 328.565425:Jupiter/Venus/Mercury |
| 05:43 | 11.385107:Ketu/Saturn/Jupiter · 41.873344:Moon/Mars/Moon · 66.093969:Mars/Moon/Saturn · 89.319332:Jupiter/Sun/Ketu · 115.707395:Mercury/Rahu/Venus · 149.549406:Sun/Rahu/Jupiter · 191.385107:Rahu/Saturn/Venus · 221.873344:Saturn/Moon/Venus · 246.093969:Ketu/Rahu/Jupiter · 269.319332:Sun/Rahu/Rahu · 295.707395:Mars/Rahu/Venus · 329.549406:Jupiter/Moon/Mars |
| 05:44 | 11.715293:Ketu/Mercury/Ketu · 42.130477:Moon/Rahu/Rahu · 66.323998:Mars/Moon/Mercury · 89.556020:Jupiter/Moon/Mars · 115.981007:Mercury/Rahu/Moon · 149.877617:Sun/Rahu/Saturn · 191.715293:Rahu/Saturn/Moon · 222.130477:Saturn/Mars/Mars · 246.323998:Ketu/Rahu/Saturn · 269.556020:Sun/Rahu/Jupiter · 295.981007:Mars/Rahu/Moon · 329.877617:Jupiter/Moon/Jupiter |
| 05:45 | 12.044864:Ketu/Mercury/Venus · 42.387250:Moon/Rahu/Jupiter · 66.553939:Mars/Moon/Venus · 89.792838:Jupiter/Moon/Jupiter · 116.254907:Mercury/Jupiter/Jupiter · 150.205927:Sun/Rahu/Mercury · 192.044864:Rahu/Saturn/Rahu · 222.387250:Saturn/Mars/Saturn · 246.553939:Ketu/Rahu/Mercury · 269.792838:Sun/Rahu/Saturn · 296.254907:Mars/Jupiter/Jupiter · 330.205927:Jupiter/Moon/Mercury |
| 05:46 | 12.373818:Ketu/Mercury/Moon · 42.643663:Moon/Rahu/Saturn · 66.783793:Rahu/Rahu/Rahu · 90.029787:Jupiter/Moon/Saturn · 116.529095:Mercury/Jupiter/Saturn · 150.534332:Sun/Rahu/Venus · 192.373818:Rahu/Saturn/Jupiter · 222.643663:Saturn/Mars/Ketu · 246.783793:Ketu/Rahu/Ketu · 270.029787:Sun/Rahu/Saturn · 296.529095:Mars/Jupiter/Saturn · 330.534332:Jupiter/Moon/Sun |
| 05:47 | 12.702153:Ketu/Mercury/Rahu · 42.899719:Moon/Rahu/Mercury · 67.013561:Rahu/Rahu/Jupiter · 90.266868:Jupiter/Moon/Ketu · 116.803571:Mercury/Jupiter/Mercury · 150.862828:Sun/Rahu/Sun · 192.702153:Rahu/Mercury/Mercury · 222.899719:Saturn/Rahu/Rahu · 247.013561:Ketu/Rahu/Venus · 270.266868:Sun/Rahu/Mercury · 296.803571:Mars/Jupiter/Mercury · 330.862828:Jupiter/Mars/Saturn |
| 05:50 | 13.683427:Venus/Venus/Venus · 43.665755:Moon/Rahu/Moon · 67.702371:Rahu/Rahu/Mercury · 90.978911:Jupiter/Mars/Mercury · 117.628719:Mercury/Jupiter/Rahu · 151.848802:Sun/Jupiter/Mercury · 193.683427:Rahu/Mercury/Rahu · 223.665755:Saturn/Rahu/Saturn · 247.702371:Ketu/Jupiter/Jupiter · 270.978911:Sun/Rahu/Moon · 297.628719:Mars/Jupiter/Rahu · 331.848802:Jupiter/Rahu/Jupiter |

**Stable vs sensitive:** the ascendant stays Aries and cusp longitudes move smoothly, but cusp sub and sub-sub lords change frequently. H1 star lord changes from Ketu to Venus at 05:50; H3 changes from Mars to Rahu at 05:46. Planet signs and star/sub lords are stable in these samples, but Mercury's house changes from H1 to H12 after 05:40, Jupiter from H11 to H10 after 05:40, and Sun from H1 to H12 at 05:50. Moon sub-sub changes from Jupiter to Saturn at 05:50.

KP Moon longitude varies from `243.245924°` to `243.339827°`; all samples remain Mula and Ketu is the birth Mahadasha lord. Balance varies from `5.295890` to `5.246591` years (about 18 days). The current Dasha at report time remains Sun/Mercury/Rahu in these samples.

The software's rule-based evidence labels vary substantially with the sampled birth time. In the 05:45 run, career, finance, and marriage have no qualifying periods; those outcomes must not be interpreted as validated predictions. Business and marriage have no qualifying periods at any sampled time. These labels reflect configured cusp/significator/Dasha intersections only; they are not outcome probabilities.

## Significators and prediction rules

The implemented significator hierarchy is traceable and limited to planet occupation, planet ownership, star-lord occupation/ownership, plus node dispositor occupation/ownership. Each link has `significationEvidence` (`house`, `rule`, `relatedPlanet`). There is no conjunction/aspect association, no strong/weak ranking, and no inferred contrary significator where a reviewed rule is absent.

Report topic houses are explicit software conventions: career/finance 2/6/10/11; business 2/7/10/11; marriage 2/7/11; education 4/5/9; property 4/11/12; foreign matters 3/9/12; health 1/6/8/12 (not a diagnosis). A report candidate period is now emitted only if every selected topic cusp sub lord signifies a topic house **and** all three Dasha lords do so during that period. `sufficient` means only that those configured checks returned evidence; it does not mean statistically sufficient or predictive. Contrary significators remain empty because no validated topic-specific contrary rule is configured.

No verified historical event profiles or dates, backtest results, or predictive accuracy statistics are available. Separate development/validation datasets are defined but empty. No one-person calibration was performed.

## Question and saved-report checks

`tests/kp-question-accuracy.test.mjs` exercises 34 distinct KP questions in English, Hindi, and Hinglish, including career change, business, finance, marriage, education, foreign travel, property, current Mahadasha, upcoming Bhukti, 7th/10th cusp sub lords, significators, supportive/challenging periods, and health. Answers are checked for the selected chart hash, actual saved cusp evidence, KP significators, KP Dasha evidence, and limitations. Missing cusp/Moon data produces an unavailable answer rather than a substitute. Legacy reports without the added KP Dasha payload derive it from their saved KP Moon, never the selected-chart Moon.

The deterministic `provenance.resultHash` covers calculation data (including KP planets/cusps) and excludes generated report timestamps. Repeated identical chart inputs produce the same hash and KP Dasha result. The KP report is returned within the chart result object used for `SavedChart.result`; saved-chart validation accepts the added KP Dasha payload and remains compatible with older `kp-report-v1` snapshots. No database migration or database write was run.

## Independent references, differences, and limitations

| Requested comparison | Status |
|---|---|
| Three independent KP reference profiles | **Not available.** No trusted KP-mode reference vectors with reproducible birth data/settings were found. |
| Planetary longitude differences vs independent KP software | **Not calculated.** No comparable external KP output. |
| Placidus cusp differences vs independent KP software | **Not calculated.** No comparable external KP output. |
| KP ayanamsa, subdivision, and Dasha differences vs external values | **Not calculated.** The values above are internal calculations, not external reference results. |
| Historical event backtesting | **Not performed.** No verified event dataset supplied or found. |
| JPL Horizons/DE441 | Existing JPL fixtures compare selected tropical positions/rates. They do not validate KP ayanamsa, sidereal longitudes, Placidus cusps, nodes, KP lords, Dasha, or prediction rules. |
| PyJHora | Existing fixtures use Lahiri and the Swiss Ephemeris family; they are not independent KP-mode references. |

Remaining limitations include user-verified birth data/location, UTC-as-UT1 time-scale approximation, no independent KP reference vectors, no independent KP Dasha dates, no historical events, no transit filter, unavailable combustion, omitted conjunction/aspect associations, and unvalidated outcome rules. Therefore independent reproducibility and predictive accuracy remain unproven, and this audit remains **INCOMPLETE**.

## Validation executed

- Focused KP, KP question, engine, Dasha, time, chart API, acceptance, import, comparison, and dashboard tests: passed.
- Final full `npm test`: 602 passed, 0 failed.
- `npx tsc --noEmit`: passed; production build's TypeScript step also passed.
- `npm run build`: passed, including `/super-admin/kp-accuracy` and its API route.
- No deployment or destructive database migration was run.
