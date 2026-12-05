import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  DEFAULT_VISUAL_DISPLAY_SETTINGS,
  VisualLearningInputError,
  parseVisualDisplaySettings,
  parseVisualLearningAction,
  resolveVisualDisplaySettings,
} from "../src/presentation/visual-learning.ts";
import { handleVisualLearningAuthorization } from "../src/server/visual-learning-handler.ts";

test("visual learning migration is additive and uses the next ordered migration name", async () => {
  const migration = readFileSync(new URL("../prisma/migrations/20261205130001_visual_learning_management/migration.sql", import.meta.url), "utf8");
  assert.doesNotMatch(migration, /\b(?:DROP\s+(?:TABLE|TYPE|INDEX|SCHEMA)|TRUNCATE\b|DELETE\s+FROM\b|UPDATE\s+["`])/i);
  for (const table of ["VisualLearningModuleSetting", "VisualizationTemplate", "VisualizationTemplateRevision", "LearningLessonVisualization", "VisualLearningAuditLog"]) {
    assert.match(migration, new RegExp(`CREATE TABLE "${table}"`));
  }
});

test("visual templates accept only built-in renderer keys and bounded fields", () => {
  const parsed = parseVisualLearningAction({
    action: "save-template",
    template: {
      slug: "vedic-rashi-intro",
      module: "VEDIC_CHART",
      category: "Charts",
      rendererKey: "vedic-rashi-chart",
      title: "Rashi chart introduction",
      educationalDescription: "A presentation-only diagram.",
    },
  });
  assert.equal(parsed.action, "save-template");
  assert.equal(parsed.template.displaySettings.theme, "light");
  assert.equal(parsed.template.displaySettings.allowExport, false);

  assert.throws(() => parseVisualLearningAction({
    action: "save-template",
    template: {
      slug: "bad-renderer",
      module: "VEDIC_CHART",
      category: "Charts",
      rendererKey: "https://attacker.example/frame",
      title: "Untrusted renderer",
      educationalDescription: "Not allowed.",
    },
  }), VisualLearningInputError);
});

test("module settings reject unknown types and malformed display options", () => {
  assert.throws(() => parseVisualLearningAction({
    action: "save-module-settings",
    settings: {
      module: "TAROT",
      enabled: true,
      visualizationStates: { "vedic-rashi-chart": false },
    },
  }), VisualLearningInputError);
  assert.throws(() => parseVisualDisplaySettings({ theme: "remote" }), VisualLearningInputError);
  assert.deepEqual(DEFAULT_VISUAL_DISPLAY_SETTINGS, {
    theme: "light",
    labelText: "",
    legendText: "",
    showLabels: true,
    showLegend: true,
    showTooltips: true,
    responsive: true,
    animation: "none",
    mobileLayout: "stack",
    allowExport: false,
    allowPrint: true,
  });

  test("module display settings act as safe defaults while template restrictions remain effective", () => {
    const moduleSettings = parseVisualDisplaySettings({ theme: "dark", showLegend: false, allowExport: true });
    const templateSettings = parseVisualDisplaySettings({ labelText: "Lesson chart" });
    const resolved = resolveVisualDisplaySettings(moduleSettings, templateSettings);
    assert.equal(resolved.theme, "dark");
    assert.equal(resolved.labelText, "Lesson chart");
    assert.equal(resolved.showLegend, false);
    assert.equal(resolved.allowExport, false);
  });
});

test("lesson associations require bounded order and non-empty explanations", () => {
  assert.throws(() => parseVisualLearningAction({
    action: "assign-lesson",
    lessonId: "lesson-1",
    templateId: "template-1",
    position: -1,
    learningExplanation: "Explanation",
  }), VisualLearningInputError);
  const parsed = parseVisualLearningAction({
    action: "assign-lesson",
    lessonId: "lesson-1",
    templateId: "template-1",
    position: 2,
    learningExplanation: "Use the diagram to review the lesson.",
  });
  assert.equal(parsed.position, 2);
});

test("visual learning management denies ADMIN and USER before invoking data access", async () => {
  for (const role of ["ADMIN", "USER", "DEVELOPER"]) {
    let accessed = false;
    const response = await handleVisualLearningAuthorization(
      new Request("https://life.example/api/super-admin/visual-learning"),
      async (_request, allowed) => {
        assert.deepEqual(allowed, ["SUPER_ADMIN"]);
        return { status: 403, user: { id: `${role}-1` } };
      },
      async () => {
        accessed = true;
        return Response.json({ ok: true });
      },
    );
    assert.equal(response.status, 403);
    assert.equal(accessed, false);
  }
});

test("visual learning management allows only the authorized Super Admin callback", async () => {
  const response = await handleVisualLearningAuthorization(
    new Request("https://life.example/api/super-admin/visual-learning"),
    async () => ({ status: 200, user: { id: "super-admin-1" } }),
    async (actorId) => Response.json({ actorId }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { actorId: "super-admin-1" });
});
