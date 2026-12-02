import { answerKundliQuestion, type AssistantChart } from "../presentation/kundli-assistant.ts";

export const KP_AUDIT_QUESTION_PROMPTS = [
  "KP career change prospects",
  "KP business prospects",
  "KP financial development",
  "KP marriage indicators",
  "KP education indicators",
  "KP foreign travel indicators",
  "KP property prospects",
  "Current KP Mahadasha",
  "Upcoming KP Bhukti",
  "10th cusp sub lord in KP",
  "7th cusp sub lord in KP",
  "KP significators of house 10",
  "KP supportive career periods",
  "KP challenging periods",
  "KP houses for marriage",
  "KP business partnership",
  "KP financial timing",
  "KP study and education",
  "KP foreign settlement",
  "KP property timing",
  "KP money houses",
  "Current KP running Dasha Bhukti Antara",
  "Next KP Bhukti after now",
  "KP sub lord of 4th cusp",
  "KP sub lord of 9th cusp",
  "KP sub lord of 12th cusp",
  "KP career houses 2 6 10 11",
  "KP marriage houses 2 7 11",
  "KP evidence for health houses",
  "KP में करियर परिवर्तन के संकेत?",
  "Hamare KP chart me business ka yog?",
  "KP वित्तीय विकास",
  "KP mein shaadi ke yog?",
  "KP mein videsh yatra ke sanket?",
] as const;

const requestedCusps: Readonly<Record<string, number>> = {
  "10th cusp sub lord in KP": 10,
  "7th cusp sub lord in KP": 7,
  "KP sub lord of 4th cusp": 4,
  "KP sub lord of 9th cusp": 9,
  "KP sub lord of 12th cusp": 12,
};

export function auditKpQuestionAnswers(chart: AssistantChart, at = new Date("2026-03-01T00:00:00.000Z")) {
  const failures: { prompt: string; reasons: string[] }[] = [];
  for (const prompt of KP_AUDIT_QUESTION_PROMPTS) {
    const answer = answerKundliQuestion(chart, prompt, "en", at);
    const reasons: string[] = [];
    if (answer.topic !== "kp") reasons.push("The prompt did not route to the KP answer engine.");
    if (answer.provenance?.chartId !== chart.provenance?.resultHash) reasons.push("The answer did not preserve the input chart identity.");
    if (!answer.evidence.some((item) => item.startsWith("House ") || item.startsWith("Missing KP"))) reasons.push("No cusp or explicit missing-cusp evidence was returned.");
    if (!answer.evidence.some((item) => item.startsWith("Planets signifying these houses:") || item.includes("Missing calculation"))) reasons.push("No significator evidence or explicit missing-data explanation was returned.");
    if (!answer.evidence.some((item) => item.startsWith("Current KP Vimshottari period:") || item.includes("Current Mahadasha/Bhukti/Antara is unavailable"))) {
      reasons.push("No KP Dasha evidence or explicit unavailable-data explanation was returned.");
    }
    if (!answer.evidence.some((item) => item.startsWith("KP rule result:") || item.startsWith("Upcoming supported Dasha periods:"))) {
      reasons.push("The answer did not explain why a period qualifies or fails the configured KP rule.");
    }
    if (!answer.evidence.some((item) => item.startsWith("Birth-time sensitivity"))) reasons.push("Birth-time sensitivity was not reported.");
    if (!answer.limitations.length) reasons.push("The answer omitted its uncertainty/limitation explanation.");
    if (answer.timing) reasons.push("The KP answer returned an unsupported event-timing payload.");
    const requestedCusp = requestedCusps[prompt];
    if (requestedCusp) {
      const cusp = chart.kp?.cusps?.find((item) => item.house === requestedCusp);
      if (!cusp || !answer.explanation.includes(`sub lord is ${cusp.sub.lord}`)) {
        reasons.push(`The answer did not use the saved KP cusp ${requestedCusp} sub lord.`);
      }
    }
    if (reasons.length) failures.push({ prompt, reasons });
  }
  return {
    tested: KP_AUDIT_QUESTION_PROMPTS.length,
    passed: KP_AUDIT_QUESTION_PROMPTS.length - failures.length,
    failures,
  };
}
