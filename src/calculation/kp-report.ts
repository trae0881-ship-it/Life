import type { calculateVimshottariDasha } from "./rules.ts";

type KpVimshottariDasha = ReturnType<typeof calculateVimshottariDasha>;

export type KpReportChart = {
  input: { fullName?: string | null; birthPlace?: string | null; localDate: string; localTime: string; timeZone: string; latitude: number; longitude: number; birthTimeAccuracy?: string };
  kp: {
    ayanamsaValue: number;
    planets: { name: string; longitude: number; degrees: number; minutes: number; seconds: number; sign: string; signLord: string; house: number; houseOwnership?: number[]; occupiedHouse?: number; retrograde: boolean | null; combustion: boolean | null; nakshatra: { name: string; lord: string; pada: number }; sub: { lord: string }; subSub: { lord: string }; significations: { houses: number[]; occupied: number[]; owned: number[]; starLordOccupied: number[]; starLordOwned: number[] }; significationEvidence: { house: number; rule: string; relatedPlanet: string }[] }[];
    cusps: { house: number; longitude: number; degrees: number; minutes: number; seconds: number; sign: string; signLord: string; nakshatra: { name: string; lord: string; pada: number }; sub: { lord: string }; subSub: { lord: string }; signifiedBy: string[] }[];
  };
  vimshottariDasha: KpVimshottariDasha;
};

export type KpPredictionSection = {
  key: string;
  title: string;
  houses: number[];
  relevantCusps: { house: number; subLord: string; starLord: string; significators: string[] }[];
  significators: string[];
  supportingSignificators: { planet: string; houses: number[]; evidence: string }[];
  contradictingSignificators: string[];
  cuspSubLords: string[];
  interpretation: string;
  reasoning: string;
  periods: { mahadasha: string; bhukti: string; antara: string; start: string; end: string }[];
  evidenceQuality: "sufficient" | "partial" | "insufficient";
  uncertainty: string;
  status: "supportive" | "uncertain";
};

export type KpReport = {
  reportVersion: "kp-report-v1";
  engineVersion: "kp-local-v1";
  generatedAt: string;
  status: "COMPLETE";
  calculationMetadata: { ayanamsa: "Krishnamurti"; ayanamsaValue: number; houseSystem: "Placidus"; nodeMode: "True node; Ketu exactly opposite"; birthDataVerified: false; warnings: string[] };
  vimshottariDasha: KpVimshottariDasha;
  houseSignifications: { house: number; theme: string; significators: string[]; cuspSubLord: string; starLord: string; interpretation: string }[];
  lifeSections: KpPredictionSection[];
  dashaAnalysis: { hierarchy: "Mahadasha > Bhukti > Antara"; current: { mahadasha: string; bhukti: string; antara: string; start: string; end: string } | null; periods: { mahadasha: string; bhukti: string; antara: string; start: string; end: string; relevantSignificators: string[] }[] };
  lifeTimeline: { period: "past" | "current" | "upcoming"; start: string; end: string; mahadasha: string; bhukti: string; antara: string; themes: string[]; certainty: "calculated" | "uncertain" }[];
  currentPeriod: { mahadasha: string; bhukti: string; antara: string; start: string; end: string; activatedHouses: number[]; significators: string[]; possibilities: string[]; challenges: string[] } | null;
  futureOutlook: { next12Months: KpPredictionSection[]; next3Years: KpPredictionSection[]; next5Years: KpPredictionSection[] };
  finalSummary: { strongestIndications: string[]; importantPeriods: string[]; uncertainties: string[]; keyLifeThemes: string[] };
};

const houseThemes = [
  "Self and personal approach", "Resources and values", "Communication and initiative", "Home and foundations",
  "Education and creativity", "Work, service and health routines", "Marriage and partnerships", "Change and shared matters",
  "Higher learning and fortune", "Career and public responsibilities", "Gains and networks", "Foreign matters and endings",
];

const lifeTopics: { key: string; title: string; houses: number[]; keyCusps: number[] }[] = [
  { key: "personality", title: "Personality and Life Direction", houses: [1, 5, 9], keyCusps: [1] },
  { key: "education", title: "Education and Skills", houses: [4, 5, 9], keyCusps: [4, 5] },
  { key: "career", title: "Career and Profession", houses: [2, 6, 10, 11], keyCusps: [6, 10] },
  { key: "business", title: "Business and Partnerships", houses: [2, 7, 10, 11], keyCusps: [7, 10] },
  { key: "finance", title: "Finance and Wealth", houses: [2, 6, 10, 11], keyCusps: [2] },
  { key: "marriage", title: "Marriage and Relationships", houses: [2, 7, 11], keyCusps: [7] },
  { key: "property", title: "Property and Assets", houses: [4, 11, 12], keyCusps: [4] },
  { key: "foreign", title: "Foreign Travel and Settlement", houses: [3, 9, 12], keyCusps: [9, 12] },
  { key: "health", title: "Health and Wellbeing", houses: [1, 6, 8, 12], keyCusps: [1, 6] },
];

function periodIntersects(period: { start: string; end: string }, at: Date, horizon: Date) {
  return Date.parse(period.end) > at.getTime() && Date.parse(period.start) < horizon.getTime();
}

export function generateKpReport(chart: KpReportChart, at = new Date()): KpReport {
  const planetByName = new Map(chart.kp.planets.map((planet) => [planet.name, planet]));
  const cuspByHouse = new Map(chart.kp.cusps.map((cusp) => [cusp.house, cusp]));

  const houseSignifications = chart.kp.cusps.map((cusp) => ({
    house: cusp.house,
    theme: houseThemes[cusp.house - 1],
    significators: cusp.signifiedBy,
    cuspSubLord: cusp.sub.lord,
    starLord: cusp.nakshatra.lord,
    interpretation: `House ${cusp.house} is anchored at ${cusp.sign} ${cusp.signLord}, with star lord ${cusp.nakshatra.lord}, sub lord ${cusp.sub.lord}, and sub-sub lord ${cusp.subSub.lord}. Calculated KP significators are ${cusp.signifiedBy.join(", ") || "not available"}.`,
  }));

  const supportingPeriods: KpPredictionSection["periods"] = [];
  for (const maha of chart.vimshottariDasha.mahadashas) {
    for (const bhukti of maha.antardashas) {
      for (const antara of bhukti.pratyantardashas) {
        supportingPeriods.push({
          mahadasha: maha.lord,
          bhukti: bhukti.lord,
          antara: antara.lord,
          start: antara.start,
          end: antara.end,
        });
      }
    }
  }

  const lifeSections = lifeTopics.map((topic) => {
    const relevantCusps = topic.keyCusps.map((house) => cuspByHouse.get(house)).filter((cusp): cusp is NonNullable<typeof cusp> => Boolean(cusp)).map((cusp) => ({
      house: cusp.house,
      subLord: cusp.sub.lord,
      starLord: cusp.nakshatra.lord,
      significators: cusp.signifiedBy,
    }));
    const cuspSubLords = relevantCusps.map((cusp) => cusp.subLord);
    const significators = [...new Set(topic.houses.flatMap((house) => cuspByHouse.get(house)?.signifiedBy ?? []))];
    const supportingSignificators = chart.kp.planets
      .filter((planet) => planet.significations.houses.some((house) => topic.houses.includes(house)))
      .map((planet) => ({
        planet: planet.name,
        houses: planet.significations.houses.filter((house) => topic.houses.includes(house)),
        evidence: planet.significationEvidence.filter((evidence) => topic.houses.includes(evidence.house)).map((evidence) => `${evidence.rule} (${evidence.relatedPlanet})`).join("; "),
      }));
    const cuspSupport = cuspSubLords.length > 0 && cuspSubLords.every((lord) => {
      const planet = planetByName.get(lord);
      return Boolean(planet?.significations.houses.some((house) => topic.houses.includes(house)));
    });
    const periods = supportingPeriods.filter((period) => {
      if (!cuspSupport) return false;
      const lords = [period.mahadasha, period.bhukti, period.antara];
      const lordSignifiesTopic = lords.every((lord) => {
        const planet = planetByName.get(lord);
        return planet?.significations.houses.some((house) => topic.houses.includes(house));
      });
      return lordSignifiesTopic && periodIntersects(period, at, new Date(at.getTime() + 5 * 365.25 * 86_400_000));
    }).slice(0, 12);
    const evidenceQuality = cuspSupport && periods.length > 0 ? "sufficient" : cuspSupport || significators.length > 0 ? "partial" : "insufficient";
    const status = evidenceQuality === "sufficient" ? "supportive" : "uncertain";
    return {
      key: topic.key,
      title: topic.title,
      houses: topic.houses,
      relevantCusps,
      significators,
      supportingSignificators,
      contradictingSignificators: [],
      cuspSubLords,
      status,
      evidenceQuality,
      interpretation: `${topic.title} is evaluated through houses ${topic.houses.join(", ")}. KP cusp sub lords are ${cuspSubLords.join(", ") || "not available"} and the calculated significators are ${significators.join(", ") || "not available"}.`,
      reasoning: cuspSupport
        ? `Every selected key cusp sub lord (${cuspSubLords.join(", ")}) signifies at least one topic house; each candidate period also requires all three Dasha lords to signify a topic house.`
        : "The selected key cusp sub lords do not all signify a topic house. The report does not infer a negative event from missing support.",
      uncertainty: "No validated, topic-specific contrary-house rule is configured; contradictory significators are left empty rather than inferred. Candidate periods are traditional indications, not guaranteed events.",
      periods,
    } satisfies KpPredictionSection;
  });

  let current: KpReport["dashaAnalysis"]["current"] = null;
  let activeMahadasha: KpReportChart["vimshottariDasha"]["mahadashas"][number] | null = null;
  let activeBhukti: KpReportChart["vimshottariDasha"]["mahadashas"][number]["antardashas"][number] | null = null;
  let activeAntara: KpReportChart["vimshottariDasha"]["mahadashas"][number]["antardashas"][number]["pratyantardashas"][number] | null = null;
  for (const maha of chart.vimshottariDasha.mahadashas) {
    if (Date.parse(maha.start) <= at.getTime() && at.getTime() < Date.parse(maha.end)) {
      activeMahadasha = maha;
      for (const bhukti of maha.antardashas) {
        if (Date.parse(bhukti.start) <= at.getTime() && at.getTime() < Date.parse(bhukti.end)) {
          activeBhukti = bhukti;
          for (const antara of bhukti.pratyantardashas) {
            if (Date.parse(antara.start) <= at.getTime() && at.getTime() < Date.parse(antara.end)) {
              activeAntara = antara;
              break;
            }
          }
          break;
        }
      }
      break;
    }
  }
  if (activeMahadasha && activeBhukti && activeAntara) {
    current = {
      mahadasha: activeMahadasha.lord,
      bhukti: activeBhukti.lord,
      antara: activeAntara.lord,
      start: activeAntara.start,
      end: activeAntara.end,
    };
  }

  const dashaPeriods = supportingPeriods.map((period) => {
    const lords = [period.mahadasha, period.bhukti, period.antara];
    return {
      ...period,
      relevantSignificators: [...new Set(lords.flatMap((lord) => planetByName.get(lord)?.significations.houses.map((house) => `H${house}`) ?? []))],
    };
  }).filter((period) => periodIntersects(period, at, new Date(at.getTime() + 5 * 365.25 * 86_400_000))).slice(0, 36);

  const lifeTimeline: KpReport["lifeTimeline"] = supportingPeriods
    .slice()
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .filter((period) => Date.parse(period.end) > at.getTime() - 365.25 * 10 * 86_400_000)
    .slice(0, 60)
    .map((period) => {
      const lords = [period.mahadasha, period.bhukti, period.antara];
      const themes = lifeSections.filter((section) => lords.some((lord) => planetByName.get(lord)?.significations.houses.some((house) => section.houses.includes(house)))).map((section) => section.title);
      const past = Date.parse(period.end) <= at.getTime();
      const periodType = past ? "past" : current && period.mahadasha === current.mahadasha && period.bhukti === current.bhukti && period.antara === current.antara ? "current" : "upcoming";
      return { period: periodType, start: period.start, end: period.end, mahadasha: period.mahadasha, bhukti: period.bhukti, antara: period.antara, themes: themes.length ? themes : ["No established topic-house connection"], certainty: themes.length ? "calculated" : "uncertain" };
    });

  const activeLords = current ? [current.mahadasha, current.bhukti, current.antara] : [];
  const activatedHouses = [...new Set(activeLords.flatMap((lord) => planetByName.get(lord)?.significations.houses ?? []))].sort((a, b) => a - b);
  const activeSignificators = activeLords.filter((lord) => planetByName.has(lord));
  const currentPeriod = current ? {
    ...current,
    activatedHouses,
    significators: activeSignificators,
    possibilities: lifeSections.filter((section) => section.status === "supportive" && section.periods.some((period) => period.mahadasha === current!.mahadasha && period.bhukti === current!.bhukti && period.antara === current!.antara)).map((section) => section.title),
    challenges: activatedHouses.length ? ["Effects depend on house contradictions and cusp sub-lord support; exact events are not guaranteed."] : ["The activated Dasha lords do not have sufficient calculated house evidence."],
  } : null;

  const futureOutlook = {
    next12Months: lifeSections.map((section) => ({ ...section, periods: section.periods.filter((period) => periodIntersects(period, at, new Date(at.getTime() + 365.25 * 86_400_000)) ) })),
    next3Years: lifeSections.map((section) => ({ ...section, periods: section.periods.filter((period) => periodIntersects(period, at, new Date(at.getTime() + 3 * 365.25 * 86_400_000)) ) })),
    next5Years: lifeSections.map((section) => ({ ...section, periods: section.periods.filter((period) => periodIntersects(period, at, new Date(at.getTime() + 5 * 365.25 * 86_400_000)) ) })),
  };

  const strong = lifeSections.filter((section) => section.status === "supportive").map((section) => section.title);
  const uncertain = lifeSections.filter((section) => section.status !== "supportive").map((section) => section.title);
  return {
    reportVersion: "kp-report-v1",
    engineVersion: "kp-local-v1",
    generatedAt: at.toISOString(),
    status: "COMPLETE",
    calculationMetadata: {
      ayanamsa: "Krishnamurti",
      ayanamsaValue: chart.kp.ayanamsaValue,
      houseSystem: "Placidus",
      nodeMode: "True node; Ketu exactly opposite",
      birthDataVerified: false,
      warnings: ["Planetary combustion is not calculated and is stored as unavailable.", "No transit filter is used to qualify KP periods.", "The birth record and coordinates are user-provided and not independently verified.", "No independent KP-mode reference vectors or documented historical-event dataset are available; this report is not an accuracy or predictive-validation claim."],
    },
    vimshottariDasha: chart.vimshottariDasha,
    houseSignifications,
    lifeSections,
    dashaAnalysis: { hierarchy: "Mahadasha > Bhukti > Antara", current, periods: dashaPeriods },
    lifeTimeline,
    currentPeriod,
    futureOutlook,
    finalSummary: {
      strongestIndications: strong,
      importantPeriods: dashaPeriods.slice(0, 12).map((period) => `${period.mahadasha} / ${period.bhukti} / ${period.antara}: ${period.start.slice(0, 10)} to ${period.end.slice(0, 10)}`),
      uncertainties: uncertain.length ? [`Timing or support remains uncertain for: ${uncertain.join(", ")}.`] : ["No topic was marked uncertain from the available KP evidence."],
      keyLifeThemes: [...new Set(lifeSections.flatMap((section) => section.status === "supportive" ? section.title : []))],
    },
  };
}
