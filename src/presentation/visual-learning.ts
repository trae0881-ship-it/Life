export const VISUALIZATION_MODULES = [
  {
    id: "VEDIC_CHART",
    label: "Vedic Chart Management",
    description: "Rashi and divisional-chart presentation controls.",
    types: [
      { key: "vedic-rashi-chart", label: "Rashi chart", category: "Charts" },
      { key: "vedic-divisional-grid", label: "Divisional chart grid", category: "Divisional charts" },
    ],
  },
  {
    id: "KP_GRAPH",
    label: "KP Graph Management",
    description: "KP lord-chain and house-significator diagrams.",
    types: [
      { key: "kp-lord-chain", label: "Planet lord chain", category: "Planetary analysis" },
      { key: "kp-house-significators", label: "House significators", category: "House analysis" },
    ],
  },
  {
    id: "NUMEROLOGY",
    label: "Numerology Visuals",
    description: "Number charts and learning diagrams.",
    types: [{ key: "numerology-number-grid", label: "Numerology number grid", category: "Number charts" }],
  },
  {
    id: "PALMISTRY",
    label: "Palmistry Diagrams",
    description: "Educational palm-line diagrams.",
    types: [{ key: "palmistry-line-map", label: "Palm-line map", category: "Hand diagrams" }],
  },
  {
    id: "TAROT",
    label: "Tarot Visuals",
    description: "Educational card-spread layouts.",
    types: [{ key: "tarot-three-card-spread", label: "Three-card spread", category: "Spreads" }],
  },
  {
    id: "LEARNING_GRAPH",
    label: "Learning Graphs",
    description: "Course and lesson progress visualizations.",
    types: [{ key: "learning-progress-graph", label: "Learning progress graph", category: "Progress" }],
  },
  {
    id: "REPORT_VISUALIZATION",
    label: "Report Visualizations",
    description: "Presentation-only summaries for existing reports.",
    types: [{ key: "report-summary-panel", label: "Report summary panel", category: "Report summaries" }],
  },
] as const;

export type VisualizationModuleId = (typeof VISUALIZATION_MODULES)[number]["id"];
export type VisualizationType = (typeof VISUALIZATION_MODULES)[number]["types"][number];
export type VisualizationTemplateStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type VisualTheme = "light" | "dark";
export type VisualDisplaySettings = {
  theme: VisualTheme;
  labelText: string;
  legendText: string;
  showLabels: boolean;
  showLegend: boolean;
  showTooltips: boolean;
  responsive: boolean;
  animation: "none" | "subtle";
  mobileLayout: "stack" | "compact";
  allowExport: boolean;
  allowPrint: boolean;
};

export const DEFAULT_VISUAL_DISPLAY_SETTINGS: VisualDisplaySettings = {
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
};

export class VisualLearningInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VisualLearningInputError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, label: string, maximum: number, required = true): string {
  if (typeof value !== "string") {
    if (!required && (value === null || value === undefined)) return "";
    throw new VisualLearningInputError(`${label} must be text.`);
  }
  const result = value.trim();
  if ((required && !result) || result.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result)) {
    throw new VisualLearningInputError(`${label} must be ${required ? "non-empty and " : ""}at most ${maximum} characters.`);
  }
  return result;
}

function recordId(value: unknown, label: string, optional = false): string | null {
  if (optional && (value === null || value === undefined || value === "")) return null;
  return text(value, label, 80);
}

export function isVisualizationModule(value: unknown): value is VisualizationModuleId {
  return VISUALIZATION_MODULES.some((module) => module.id === value);
}

export function visualizationTypes(moduleId: VisualizationModuleId) {
  return VISUALIZATION_MODULES.find((module) => module.id === moduleId)!.types;
}

export function isVisualizationType(moduleId: VisualizationModuleId, value: unknown): value is string {
  return visualizationTypes(moduleId).some((type) => type.key === value);
}

export function parseVisualDisplaySettings(value: unknown): VisualDisplaySettings {
  const source = value === undefined ? {} : value;
  if (!isRecord(source)) throw new VisualLearningInputError("Display settings must be an object.");
  const settings = { ...DEFAULT_VISUAL_DISPLAY_SETTINGS };
  if (source.theme !== undefined) {
    if (source.theme !== "light" && source.theme !== "dark") throw new VisualLearningInputError("Choose a supported display theme.");
    settings.theme = source.theme;
  }
  for (const key of ["labelText", "legendText"] as const) {
    if (source[key] !== undefined) {
      if (typeof source[key] !== "string" || source[key].trim().length > 100
        || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(source[key])) {
        throw new VisualLearningInputError(`${key} must be plain text with at most 100 characters.`);
      }
      settings[key] = source[key].trim();
    }
  }
  for (const key of ["showLabels", "showLegend", "showTooltips", "responsive", "allowExport", "allowPrint"] as const) {
    if (source[key] !== undefined) {
      if (typeof source[key] !== "boolean") throw new VisualLearningInputError(`${key} must be a boolean.`);
      settings[key] = source[key];
    }
  }
  if (source.animation !== undefined) {
    if (source.animation !== "none" && source.animation !== "subtle") throw new VisualLearningInputError("Choose a supported animation preference.");
    settings.animation = source.animation;
  }
  if (source.mobileLayout !== undefined) {
    if (source.mobileLayout !== "stack" && source.mobileLayout !== "compact") throw new VisualLearningInputError("Choose a supported mobile layout.");
    settings.mobileLayout = source.mobileLayout;
  }
  return settings;
}

export function resolveVisualDisplaySettings(moduleSettings: VisualDisplaySettings, templateSettings: VisualDisplaySettings): VisualDisplaySettings {
  return {
    theme: templateSettings.theme === DEFAULT_VISUAL_DISPLAY_SETTINGS.theme ? moduleSettings.theme : templateSettings.theme,
    labelText: templateSettings.labelText || moduleSettings.labelText,
    legendText: templateSettings.legendText || moduleSettings.legendText,
    showLabels: moduleSettings.showLabels && templateSettings.showLabels,
    showLegend: moduleSettings.showLegend && templateSettings.showLegend,
    showTooltips: moduleSettings.showTooltips && templateSettings.showTooltips,
    responsive: moduleSettings.responsive && templateSettings.responsive,
    animation: templateSettings.animation === "none" ? moduleSettings.animation : templateSettings.animation,
    mobileLayout: templateSettings.mobileLayout === "stack" ? moduleSettings.mobileLayout : templateSettings.mobileLayout,
    allowExport: moduleSettings.allowExport && templateSettings.allowExport,
    allowPrint: moduleSettings.allowPrint && templateSettings.allowPrint,
  };
}

export type VisualTemplateInput = {
  id: string | null;
  slug: string;
  module: VisualizationModuleId;
  category: string;
  rendererKey: string;
  title: string;
  educationalDescription: string;
  displaySettings: VisualDisplaySettings;
};

export type VisualModuleSettingsInput = {
  module: VisualizationModuleId;
  enabled: boolean;
  visualizationStates: Record<string, boolean>;
  defaultVisualizationType: string | null;
  displaySettings: VisualDisplaySettings;
};

export type VisualLearningAction =
  | { action: "save-template"; template: VisualTemplateInput }
  | { action: "publish-template" | "archive-template"; id: string }
  | { action: "save-module-settings"; settings: VisualModuleSettingsInput }
  | { action: "assign-lesson"; lessonId: string; templateId: string; position: number; learningExplanation: string }
  | { action: "remove-lesson-assignment"; lessonId: string; templateId: string }
  | { action: "set-lesson-enabled"; lessonId: string; enabled: boolean }
  | { action: "set-course-status"; courseId: string; status: "DRAFT" | "PUBLISHED" | "ARCHIVED" };

export function parseVisualLearningAction(value: unknown): VisualLearningAction {
  if (!isRecord(value) || typeof value.action !== "string") {
    throw new VisualLearningInputError("Choose a supported visual learning action.");
  }
  if (value.action === "save-template") {
    if (!isRecord(value.template)) throw new VisualLearningInputError("Template details are required.");
    const source = value.template;
    const module = source.module;
    if (!isVisualizationModule(module)) throw new VisualLearningInputError("Choose a supported visualization module.");
    const rendererKey = text(source.rendererKey, "Visualization type", 60);
    if (!isVisualizationType(module, rendererKey)) throw new VisualLearningInputError("That visualization type is not supported by this module.");
    const slug = text(source.slug, "Template slug", 100);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new VisualLearningInputError("Template slug must use lowercase letters, numbers, and single hyphens.");
    return {
      action: "save-template",
      template: {
        id: recordId(source.id, "Template ID", true),
        slug,
        module,
        category: text(source.category, "Template category", 80),
        rendererKey,
        title: text(source.title, "Template title", 160),
        educationalDescription: text(source.educationalDescription, "Educational description", 5000),
        displaySettings: parseVisualDisplaySettings(source.displaySettings),
      },
    };
  }
  if (value.action === "publish-template" || value.action === "archive-template") {
    return { action: value.action, id: recordId(value.id, "Template ID")! };
  }
  if (value.action === "save-module-settings") {
    if (!isRecord(value.settings)) throw new VisualLearningInputError("Module settings are required.");
    const source = value.settings;
    if (!isVisualizationModule(source.module)) throw new VisualLearningInputError("Choose a supported visualization module.");
    if (typeof source.enabled !== "boolean") throw new VisualLearningInputError("Module enabled state is required.");
    const visualizationStates: Record<string, boolean> = {};
    if (source.visualizationStates !== undefined) {
      if (!isRecord(source.visualizationStates)) throw new VisualLearningInputError("Visualization states must be an object.");
      for (const [key, state] of Object.entries(source.visualizationStates)) {
        if (!isVisualizationType(source.module, key) || typeof state !== "boolean") {
          throw new VisualLearningInputError("A visualization state is invalid for this module.");
        }
        visualizationStates[key] = state;
      }
    }
    const defaultVisualizationType = source.defaultVisualizationType === null || source.defaultVisualizationType === ""
      ? null : text(source.defaultVisualizationType, "Default visualization", 60);
    if (defaultVisualizationType && !isVisualizationType(source.module, defaultVisualizationType)) {
      throw new VisualLearningInputError("Choose a default visualization supported by this module.");
    }
    return {
      action: "save-module-settings",
      settings: {
        module: source.module,
        enabled: source.enabled,
        visualizationStates,
        defaultVisualizationType,
        displaySettings: parseVisualDisplaySettings(source.displaySettings),
      },
    };
  }
  if (value.action === "assign-lesson") {
    const position = value.position;
    if (!Number.isSafeInteger(position) || (position as number) < 0 || (position as number) > 9999) {
      throw new VisualLearningInputError("Diagram order must be a whole number from 0 to 9999.");
    }
    return {
      action: "assign-lesson",
      lessonId: recordId(value.lessonId, "Lesson ID")!,
      templateId: recordId(value.templateId, "Template ID")!,
      position: position as number,
      learningExplanation: text(value.learningExplanation, "Learning explanation", 2000),
    };
  }
  if (value.action === "remove-lesson-assignment") {
    return {
      action: "remove-lesson-assignment",
      lessonId: recordId(value.lessonId, "Lesson ID")!,
      templateId: recordId(value.templateId, "Template ID")!,
    };
  }
  if (value.action === "set-lesson-enabled") {
    if (typeof value.enabled !== "boolean") throw new VisualLearningInputError("Lesson enabled state is required.");
    return { action: "set-lesson-enabled", lessonId: recordId(value.lessonId, "Lesson ID")!, enabled: value.enabled };
  }
  if (value.action === "set-course-status") {
    if (value.status !== "DRAFT" && value.status !== "PUBLISHED" && value.status !== "ARCHIVED") {
      throw new VisualLearningInputError("Choose a supported course publication status.");
    }
    return { action: "set-course-status", courseId: recordId(value.courseId, "Course ID")!, status: value.status };
  }
  throw new VisualLearningInputError("Choose a supported visual learning action.");
}
