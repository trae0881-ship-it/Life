"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  DEFAULT_VISUAL_DISPLAY_SETTINGS,
  VISUALIZATION_MODULES,
  isVisualizationModule,
  visualizationTypes,
  type VisualDisplaySettings,
  type VisualizationModuleId,
  type VisualizationTemplateStatus,
} from "@/presentation/visual-learning";

const VisualizationPreview = dynamic(() => import("../learning/VisualizationPreview"));
type ModuleSettings = {
  id: VisualizationModuleId;
  enabled: boolean;
  visualizationStates: Record<string, boolean>;
  displaySettings: VisualDisplaySettings;
  defaultVisualizationType: string | null;
  updatedAt: string | null;
};
type Revision = { version: number; action: string; createdAt: string; actor: { email: string } };
type Template = {
  id: string;
  slug: string;
  module: VisualizationModuleId;
  category: string;
  rendererKey: string;
  title: string;
  educationalDescription: string;
  displaySettings: VisualDisplaySettings;
  status: VisualizationTemplateStatus;
  version: number;
  updatedAt: string;
  _count: { lessons: number; revisions: number };
  lessons: { lessonId: string; position: number; learningExplanation: string; lesson: { title: string; course: { title: string } } }[];
  revisions: Revision[];
};
type LessonOption = { id: string; title: string; enabled: boolean; course: { id: string; title: string; status: "DRAFT" | "PUBLISHED" | "ARCHIVED" } };
type AuditEvent = { id: string; actor: { email: string }; action: string; targetType: string; targetId: string; createdAt: string };
type Assignment = {
  lessonId: string;
  templateId: string;
  position: number;
  learningExplanation: string;
  lesson: { title: string; course: { title: string } };
};
type TemplateRevision = { version: number; action: string; snapshot: unknown; createdAt: string; actor: { email: string } };
type ManagementData = {
  dashboard: {
    availableVisualizations: number;
    publishedTemplates: number;
    draftTemplates: number;
    publishedDiagrams: number;
    failedVisualizationTests: number | null;
    renderingErrors: number | null;
    renderingPerformanceMs: number | null;
  };
  modules: ((typeof VISUALIZATION_MODULES)[number] & ModuleSettings)[];
  moduleTemplateCounts: { module: VisualizationModuleId; count: number }[];
  templates: Template[];
  totalTemplates: number;
  page: number;
  pageCount: number;
  recentTemplates: Pick<Template, "id" | "title" | "module" | "status" | "version" | "updatedAt">[];
  lessons: LessonOption[];
  lessonTotal: number;
  lessonPage: number;
  lessonPageCount: number;
  auditEvents: AuditEvent[];
  assignments: Assignment[];
  assignmentTotal: number;
  assignmentPage: number;
  assignmentPageCount: number;
  templateRevisions: TemplateRevision[];
  revisionTotal: number;
  revisionPage: number;
  revisionPageCount: number;
};
type TemplateDraft = {
  id: string | null;
  slug: string;
  module: VisualizationModuleId;
  category: string;
  rendererKey: string;
  title: string;
  educationalDescription: string;
  displaySettings: VisualDisplaySettings;
};

function blankDraft(module: VisualizationModuleId = "VEDIC_CHART", preferredType?: string | null): TemplateDraft {
  const rendererKey = visualizationTypes(module).find((type) => type.key === preferredType)?.key
    ?? visualizationTypes(module)[0].key;
  return {
    id: null,
    slug: "",
    module,
    category: "",
    rendererKey,
    title: "",
    educationalDescription: "",
    displaySettings: { ...DEFAULT_VISUAL_DISPLAY_SETTINGS },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function responseError(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  return isRecord(body) && typeof body.error === "string" ? body.error : `Request failed (HTTP ${response.status}).`;
}

function isManagementData(value: unknown): value is ManagementData {
  if (!isRecord(value) || !isRecord(value.dashboard)) return false;
  return Array.isArray(value.modules) && Array.isArray(value.templates)
    && Array.isArray(value.moduleTemplateCounts) && Array.isArray(value.lessons)
    && Array.isArray(value.recentTemplates) && Array.isArray(value.auditEvents)
    && Number.isSafeInteger(value.totalTemplates) && Number.isSafeInteger(value.page)
    && Number.isSafeInteger(value.pageCount) && Number.isSafeInteger(value.lessonPage)
    && Number.isSafeInteger(value.lessonPageCount) && Number.isSafeInteger(value.lessonTotal)
    && Number.isSafeInteger(value.assignmentTotal) && Number.isSafeInteger(value.assignmentPage)
    && Number.isSafeInteger(value.assignmentPageCount) && Number.isSafeInteger(value.revisionTotal)
    && Number.isSafeInteger(value.revisionPage) && Number.isSafeInteger(value.revisionPageCount)
    && Array.isArray(value.assignments) && Array.isArray(value.templateRevisions);
}

function moduleFromSection(section: string): VisualizationModuleId | null {
  return isVisualizationModule(section) ? section : null;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <article className="super-admin-card"><h2>{label}</h2><p>{value}</p></article>;
}

function DisplayControls({
  value,
  onChange,
}: {
  value: VisualDisplaySettings;
  onChange(next: VisualDisplaySettings): void;
}) {
  function update<K extends keyof VisualDisplaySettings>(key: K, next: VisualDisplaySettings[K]) {
    onChange({ ...value, [key]: next });
  }
  return <div className="visual-learning-settings-grid">
    <label>Theme<select onChange={(event) => update("theme", event.target.value as VisualDisplaySettings["theme"])} value={value.theme}><option value="light">Light</option><option value="dark">Dark</option></select></label>
    <label>Animation<select onChange={(event) => update("animation", event.target.value as VisualDisplaySettings["animation"])} value={value.animation}><option value="none">None</option><option value="subtle">Subtle</option></select></label>
    <label>Mobile layout<select onChange={(event) => update("mobileLayout", event.target.value as VisualDisplaySettings["mobileLayout"])} value={value.mobileLayout}><option value="stack">Stack</option><option value="compact">Compact</option></select></label>
    <label>Chart label<input maxLength={100} onChange={(event) => update("labelText", event.target.value)} value={value.labelText} /></label>
    <label>Legend text<input maxLength={100} onChange={(event) => update("legendText", event.target.value)} value={value.legendText} /></label>
    <label className="visual-learning-check"><input checked={value.showLabels} onChange={(event) => update("showLabels", event.target.checked)} type="checkbox" /> Chart labels</label>
    <label className="visual-learning-check"><input checked={value.showLegend} onChange={(event) => update("showLegend", event.target.checked)} type="checkbox" /> Legends</label>
    <label className="visual-learning-check"><input checked={value.showTooltips} onChange={(event) => update("showTooltips", event.target.checked)} type="checkbox" /> Tooltips</label>
    <label className="visual-learning-check"><input checked={value.responsive} onChange={(event) => update("responsive", event.target.checked)} type="checkbox" /> Responsive sizing</label>
    <label className="visual-learning-check"><input checked={value.allowExport} onChange={(event) => update("allowExport", event.target.checked)} type="checkbox" /> SVG export</label>
    <label className="visual-learning-check"><input checked={value.allowPrint} onChange={(event) => update("allowPrint", event.target.checked)} type="checkbox" /> Print</label>
  </div>;
}

export default function VisualLearningManagement({ section }: { section: string }) {
  const [data, setData] = useState<ManagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);
  const [lessonPage, setLessonPage] = useState(1);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [revisionPage, setRevisionPage] = useState(1);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [lessonQueryInput, setLessonQueryInput] = useState("");
  const [lessonQuery, setLessonQuery] = useState("");
  const [draft, setDraft] = useState<TemplateDraft>(() => blankDraft());
  const [selectedId, setSelectedId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const [lessonEnabled, setLessonEnabled] = useState(false);
  const [courseStatus, setCourseStatus] = useState<LessonOption["course"]["status"]>("DRAFT");
  const [position, setPosition] = useState("0");
  const [explanation, setExplanation] = useState("");
  const [settingsModule, setSettingsModule] = useState<VisualizationModuleId>("VEDIC_CHART");
  const [moduleEnabled, setModuleEnabled] = useState(true);
  const [typeStates, setTypeStates] = useState<Record<string, boolean>>({});
  const [displaySettings, setDisplaySettings] = useState<VisualDisplaySettings>({ ...DEFAULT_VISUAL_DISPLAY_SETTINGS });
  const [defaultType, setDefaultType] = useState("");

  const activeModule = moduleFromSection(section);
  const queryModule = section === "visualTemplates" ? null : activeModule;
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        lessonPage: String(lessonPage),
        assignmentPage: String(assignmentPage),
        revisionPage: String(revisionPage),
      });
      if (queryModule) params.set("module", queryModule);
      if (query) params.set("q", query);
      if (lessonQuery) params.set("lessonQ", lessonQuery);
      if (selectedId) params.set("templateId", selectedId);
      const response = await fetch(`/api/super-admin/visual-learning?${params}`, { cache: "no-store", signal });
      if (!response.ok) throw new Error(await responseError(response));
      const body: unknown = await response.json();
      if (!isManagementData(body)) throw new Error("Visualization management response was invalid.");
      setData(body);
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "Visualization data could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [assignmentPage, lessonPage, lessonQuery, page, query, queryModule, revisionPage, selectedId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    setPage(1);
    setSelectedId("");
    setAssignmentPage(1);
    setRevisionPage(1);
  }, [section]);

  useEffect(() => {
    const selected = data?.templates.find((template) => template.id === selectedId);
    if (selected) {
      setDraft({
        id: selected.id,
        slug: selected.slug,
        module: selected.module,
        category: selected.category,
        rendererKey: selected.rendererKey,
        title: selected.title,
        educationalDescription: selected.educationalDescription,
        displaySettings: selected.displaySettings,
      });
    } else if (!selectedId) {
      const moduleId = activeModule ?? settingsModule;
      setDraft(blankDraft(moduleId, defaultRenderer(moduleId)));
    }
  }, [activeModule, data?.modules, data?.templates, selectedId, settingsModule]);

  useEffect(() => {
    const settingModule = activeModule ?? settingsModule;
    const setting = data?.modules.find((item) => item.id === settingModule);
    if (!setting) return;
    setModuleEnabled(setting.enabled);
    setTypeStates(setting.visualizationStates);
    setDisplaySettings(setting.displaySettings);
    setDefaultType(setting.defaultVisualizationType ?? "");
  }, [activeModule, data?.modules, settingsModule]);

  const currentModule = activeModule ?? settingsModule;
  const currentModuleInfo = VISUALIZATION_MODULES.find((item) => item.id === currentModule)!;
  const defaultRenderer = (moduleId: VisualizationModuleId) =>
    data?.modules.find((item) => item.id === moduleId)?.defaultVisualizationType;
  const editorRenderer = draft.rendererKey || currentModuleInfo.types[0].key;
  const matchingLessons = data?.lessons ?? [];
  const selectedLessonOption = matchingLessons.find((lesson) => lesson.id === lessonId);

  useEffect(() => {
    if (!selectedLessonOption) return;
    setLessonEnabled(selectedLessonOption.enabled);
    setCourseStatus(selectedLessonOption.course.status);
  }, [selectedLessonOption?.id, selectedLessonOption?.enabled, selectedLessonOption?.course.status]);

  async function mutate(payload: Record<string, unknown>, successMessage: string) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/super-admin/visual-learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setNotice(successMessage);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The visualization change could not be saved.");
    } finally {
      setWorking(false);
    }
  }

  function submitTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate({ action: "save-template", template: draft }, "Saved as a draft. Publish it after preview and review.");
    setSelectedId("");
    setDraft(blankDraft(activeModule ?? draft.module));
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate({
      action: "save-module-settings",
      settings: {
        module: activeModule ?? settingsModule,
        enabled: moduleEnabled,
        visualizationStates: typeStates,
        displaySettings,
        defaultVisualizationType: defaultType || null,
      },
    }, "Visualization settings saved.");
  }

  function assignVisualization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || !lessonId) return;
    void mutate({
      action: "assign-lesson",
      templateId: selectedId,
      lessonId,
      position: Number(position),
      learningExplanation: explanation,
    }, "Diagram association saved. Students see published templates only.");
  }

  function selectTemplate(template: Template) {
    setSelectedId(template.id);
    setAssignmentPage(1);
    setRevisionPage(1);
    setLessonId("");
    setExplanation("");
    setPosition("0");
  }

  function templateForm(moduleDefault: VisualizationModuleId) {
    const moduleTypes = visualizationTypes(draft.module);
    return <section className="visual-learning-panel visual-learning-editor">
      <form className="visual-learning-form" key={draft.id ?? `new-${moduleDefault}`} onSubmit={submitTemplate}>
        <div className="visual-learning-panel-title"><h2>{draft.id ? "Edit visualization template" : "Create visualization template"}</h2>{draft.id && <button className="visual-learning-secondary" onClick={() => { setSelectedId(""); setDraft(blankDraft(moduleDefault, defaultRenderer(moduleDefault))); }} type="button">New template</button>}</div>
        <label>Template title<input maxLength={160} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} required value={draft.title} /></label>
        <label>Unique slug<input maxLength={100} onChange={(event) => setDraft((current) => ({ ...current, slug: event.target.value }))} pattern="[a-z0-9]+(-[a-z0-9]+)*" required value={draft.slug} /></label>
        <div className="visual-learning-form-row">
          <label>Module<select onChange={(event) => {
            const module = event.target.value as VisualizationModuleId;
            setDraft((current) => ({ ...current, module, rendererKey: blankDraft(module, defaultRenderer(module)).rendererKey }));
          }} value={draft.module}>{VISUALIZATION_MODULES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label>Visualization type<select onChange={(event) => setDraft((current) => ({ ...current, rendererKey: event.target.value }))} value={draft.rendererKey}>{moduleTypes.map((type) => <option key={type.key} value={type.key}>{type.label}</option>)}</select></label>
        </div>
        <label>Topic / category<input maxLength={80} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} required value={draft.category} /></label>
        <label>Educational explanation<textarea maxLength={5000} onChange={(event) => setDraft((current) => ({ ...current, educationalDescription: event.target.value }))} required value={draft.educationalDescription} /></label>
        <h3>Template display settings</h3>
        <DisplayControls onChange={(displaySettings) => setDraft((current) => ({ ...current, displaySettings }))} value={draft.displaySettings} />
        <p className="visual-learning-note">Templates configure presentation only. The renderer is allow-listed and cannot change calculation results or stored reports.</p>
        <button disabled={working} type="submit">{working ? "Saving…" : "Save draft"}</button>
      </form>
      <div className="visual-learning-preview-panel">
        <h2>Preview</h2>
        <p>{draft.educationalDescription || "Preview uses illustrative layouts, not calculated chart data."}</p>
        <VisualizationPreview rendererKey={editorRenderer} title={draft.title || "Visualization preview"} settings={draft.displaySettings} />
      </div>
    </section>;
  }

  function moduleSettingsForm(moduleId: VisualizationModuleId) {
    const module = VISUALIZATION_MODULES.find((item) => item.id === moduleId)!;
    return <form className="visual-learning-panel visual-learning-settings-form" onSubmit={saveSettings}>
      <header><div><h2>{module.label}</h2><p>{module.description}</p></div><label className="visual-learning-check"><input checked={moduleEnabled} onChange={(event) => setModuleEnabled(event.target.checked)} type="checkbox" /> Module enabled</label></header>
      <fieldset><legend>Supported visualizations</legend>
        {module.types.map((type) => <label className="visual-learning-check" key={type.key}>
          <input checked={typeStates[type.key] ?? true} onChange={(event) => setTypeStates((states) => ({ ...states, [type.key]: event.target.checked }))} type="checkbox" />
          {type.label}<small>{type.category}</small>
        </label>)}
      </fieldset>
      <label className="visual-learning-field">Default chart view<select onChange={(event) => setDefaultType(event.target.value)} value={defaultType}>
        <option value="">Use system default</option>{module.types.map((type) => <option key={type.key} value={type.key}>{type.label}</option>)}
      </select></label>
      <h3>Presentation defaults</h3>
      <DisplayControls onChange={setDisplaySettings} value={displaySettings} />
      <p className="visual-learning-note">Visibility inherits the current published-course and lesson access rules. This project has no separate student subscription-entitlement model; API/developer plans are not used as learning permissions.</p>
      <button disabled={working} type="submit">{working ? "Saving…" : "Save settings"}</button>
      {data?.modules.find((item) => item.id === moduleId)?.updatedAt && <small className="visual-learning-updated">Updated {new Date(data.modules.find((item) => item.id === moduleId)!.updatedAt!).toLocaleString()}</small>}
    </form>;
  }

  function templateList() {
    return <section className="visual-learning-panel">
      <div className="visual-learning-panel-title"><div><h2>Visualization templates</h2><p>{data?.totalTemplates ?? 0} matching templates · page {data?.page ?? page} of {data?.pageCount ?? 1}</p></div></div>
      <form className="visual-learning-filter" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(queryInput.trim()); }}>
        <label>Search title, slug, or category<input maxLength={100} onChange={(event) => setQueryInput(event.target.value)} value={queryInput} /></label>
        <button type="submit">Search</button>
        <button className="visual-learning-secondary" onClick={() => { setQueryInput(""); setQuery(""); setPage(1); }} type="button">Clear</button>
      </form>
      {templateForm(activeModule ?? draft.module)}
      <div className="visual-learning-template-list">
        {data?.templates.map((template) => <article className={`visual-learning-template${template.id === selectedId ? " is-selected" : ""}`} key={template.id}>
          <div className="visual-learning-template-heading">
            <div><small>{template.module.replaceAll("_", " ")} · {template.category}</small><h3>{template.title}</h3><p>{template.slug} · v{template.version} · {template.status.toLowerCase()}</p></div>
            <button onClick={() => selectTemplate(template)} type="button">{template.id === selectedId ? "Selected" : "Edit / preview"}</button>
          </div>
          <p>{template.educationalDescription}</p>
          <div className="visual-learning-template-actions">
            <button disabled={working || template.status === "PUBLISHED"} onClick={() => void mutate({ action: "publish-template", id: template.id }, "Template published.")} type="button">Publish</button>
            <button disabled={working || template.status === "ARCHIVED"} onClick={() => void mutate({ action: "archive-template", id: template.id }, "Template archived; its source and history were retained.")} type="button">Archive</button>
            <span>{template._count.lessons} lesson links · {template._count.revisions} revisions</span>
          </div>
          {template.revisions.length > 0 && <details className="visual-learning-history"><summary>Recent change history</summary><ul>{template.revisions.map((revision) => <li key={`${template.id}-${revision.version}`}>v{revision.version} · {revision.action.replaceAll("_", " ").toLowerCase()} · {revision.actor.email} · {new Date(revision.createdAt).toLocaleString()}</li>)}</ul></details>}
        </article>)}
      </div>
      {!loading && data?.templates.length === 0 && <p className="visual-learning-empty">No templates match this filter.</p>}
      <nav aria-label="Visualization template pages" className="visual-learning-pagination">
        <button disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} type="button">Previous</button>
        <span>{data?.page ?? page} / {data?.pageCount ?? 1}</span>
        <button disabled={page >= (data?.pageCount ?? 1) || loading} onClick={() => setPage((value) => value + 1)} type="button">Next</button>
      </nav>
    </section>;
  }

  function lessonAssignment() {
    const selected = data?.templates.find((template) => template.id === selectedId);
    return <section className="visual-learning-panel">
      <h2>Lesson diagram assignments</h2>
      <p>Associate templates with existing courses and lessons. Only published templates, enabled lessons, published courses, and enabled modules are shown to learners.</p>
      {!selected && <p className="visual-learning-note">Select a template above to edit its lesson associations.</p>}
      {selected && <>
        <form className="visual-learning-filter" onSubmit={(event) => { event.preventDefault(); setLessonPage(1); setLessonQuery(lessonQueryInput.trim()); }}>
          <label>Find a course or lesson<input maxLength={100} onChange={(event) => setLessonQueryInput(event.target.value)} value={lessonQueryInput} /></label>
          <button type="submit">Search lessons</button>
        </form>
        <form className="visual-learning-form visual-learning-assignment" onSubmit={assignVisualization}>
          <label>Lesson<select onChange={(event) => setLessonId(event.target.value)} required value={lessonId}>
            <option value="">Choose a lesson</option>{matchingLessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.course.title} · {lesson.title}{lesson.enabled ? "" : " (disabled)"}</option>)}
          </select></label>
          <label>Order<input max={9999} min={0} onChange={(event) => setPosition(event.target.value)} required type="number" value={position} /></label>
          <label>Learning explanation<textarea maxLength={2000} onChange={(event) => setExplanation(event.target.value)} required value={explanation} /></label>
          <button disabled={working || !lessonId} type="submit">Save association</button>
        </form>
        {selectedLessonOption && <section className="visual-learning-publication">
          <h3>Lesson publication</h3>
          <p>{selectedLessonOption.course.title} · {selectedLessonOption.title}</p>
          <form onSubmit={(event) => {
            event.preventDefault();
            void mutate({ action: "set-lesson-enabled", lessonId: selectedLessonOption.id, enabled: lessonEnabled }, "Lesson availability updated.");
          }}>
            <label className="visual-learning-check"><input checked={lessonEnabled} onChange={(event) => setLessonEnabled(event.target.checked)} type="checkbox" /> Lesson enabled</label>
            <button disabled={working || lessonEnabled === selectedLessonOption.enabled} type="submit">Save lesson availability</button>
          </form>
          <form onSubmit={(event) => {
            event.preventDefault();
            void mutate({ action: "set-course-status", courseId: selectedLessonOption.course.id, status: courseStatus }, "Course publication status updated.");
          }}>
            <label>Course status<select onChange={(event) => setCourseStatus(event.target.value as LessonOption["course"]["status"])} value={courseStatus}>
              <option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option>
            </select></label>
            <button disabled={working || courseStatus === selectedLessonOption.course.status} type="submit">Save course status</button>
          </form>
        </section>}
        <p className="visual-learning-note">Showing {data?.lessons.length ?? 0} of {data?.lessonTotal ?? 0} lessons. Search or use the page controls for additional lessons.</p>
        <nav aria-label="Lesson pages" className="visual-learning-pagination">
          <button disabled={lessonPage <= 1 || loading} onClick={() => setLessonPage((value) => Math.max(1, value - 1))} type="button">Previous</button>
          <span>{data?.lessonPage ?? lessonPage} / {data?.lessonPageCount ?? 1}</span>
          <button disabled={lessonPage >= (data?.lessonPageCount ?? 1) || loading} onClick={() => setLessonPage((value) => value + 1)} type="button">Next</button>
        </nav>
        {data && data.assignments.length > 0 && <ul className="visual-learning-assigned">{data.assignments.map((entry) => <li key={entry.lessonId}>
          <span>{entry.lesson.course.title} · {entry.lesson.title} <small>#{entry.position}</small><br />{entry.learningExplanation}</span>
          <button disabled={working} onClick={() => void mutate({ action: "remove-lesson-assignment", lessonId: entry.lessonId, templateId: selected.id }, "Lesson association removed; the template and its version history remain.")} type="button">Unassign</button>
        </li>)}</ul>}
        {data && data.assignmentTotal > 0 ? <nav aria-label="Diagram assignment pages" className="visual-learning-pagination">
          <button disabled={assignmentPage <= 1 || loading} onClick={() => setAssignmentPage((value) => Math.max(1, value - 1))} type="button">Previous</button>
          <span>{data.assignmentPage} / {data.assignmentPageCount}</span>
          <button disabled={assignmentPage >= data.assignmentPageCount || loading} onClick={() => setAssignmentPage((value) => value + 1)} type="button">Next</button>
        </nav> : <p className="visual-learning-empty">No diagrams are assigned to this template.</p>}
        <h3 className="visual-learning-history-heading">Template change history ({data?.revisionTotal ?? 0})</h3>
        {data && data.templateRevisions.length > 0 ? <ul className="visual-learning-history-list">{data.templateRevisions.map((revision) => <li key={`${selected.id}-${revision.version}`}>
          <b>v{revision.version} · {revision.action.replaceAll("_", " ").toLowerCase()}</b>
          <span>{revision.actor.email} · {new Date(revision.createdAt).toLocaleString()}</span>
          <details><summary>View saved version</summary><pre>{JSON.stringify(revision.snapshot, null, 2)}</pre></details>
        </li>)}</ul> : <p className="visual-learning-empty">No revisions recorded yet.</p>}
        {data && data.revisionTotal > 0 ? <nav aria-label="Template revision pages" className="visual-learning-pagination">
          <button disabled={revisionPage <= 1 || loading} onClick={() => setRevisionPage((value) => Math.max(1, value - 1))} type="button">Previous</button>
          <span>{data.revisionPage} / {data.revisionPageCount}</span>
          <button disabled={revisionPage >= data.revisionPageCount || loading} onClick={() => setRevisionPage((value) => value + 1)} type="button">Next</button>
        </nav> : null}
      </>}
    </section>;
  }

  if (loading && !data) return <p aria-live="polite" className="super-admin-state">Loading visualization management…</p>;
  return <section className="visual-learning-management">
    <p className="super-admin-description">Manage approved visualization types, educational templates, and lesson associations. Previews are illustrative and presentation settings never replace trusted calculations or saved reports.</p>
    {error && <div className="super-admin-error" role="alert"><p>{error}</p><button onClick={() => void load()} type="button">Retry</button></div>}
    {notice && <p className="visual-learning-notice" role="status">{notice}</p>}
    {loading && <p aria-live="polite" className="super-admin-state">Refreshing visual learning data…</p>}
    {data && section === "visualDashboard" && <>
      <div className="visual-learning-metrics">
        <Metric label="Available visualization types" value={data.dashboard.availableVisualizations} />
        <Metric label="Active modules" value={data.modules.filter((module) => module.enabled).length} />
        <Metric label="Published templates" value={data.dashboard.publishedTemplates} />
        <Metric label="Published lesson diagrams" value={data.dashboard.publishedDiagrams} />
        <Metric label="Draft templates" value={data.dashboard.draftTemplates} />
        <Metric label="Failed visualization tests" value={data.dashboard.failedVisualizationTests === null ? "Not collected" : data.dashboard.failedVisualizationTests} />
        <Metric label="Rendering errors" value={data.dashboard.renderingErrors === null ? "Not collected" : data.dashboard.renderingErrors} />
        <Metric label="Rendering performance" value={data.dashboard.renderingPerformanceMs === null ? "Not measured" : `${data.dashboard.renderingPerformanceMs} ms`} />
      </div>
      <section className="visual-learning-panel"><h2>Module coverage</h2><div className="visual-learning-coverage">
        {data.modules.map((module) => {
          const count = data.moduleTemplateCounts.find((entry) => entry.module === module.id)?.count ?? 0;
          return <article key={module.id}><div><h3>{module.label}</h3><span>{count} templates · {module.types.length} supported types</span></div><b className={module.enabled ? "is-enabled" : "is-disabled"}>{module.enabled ? "Active" : "Disabled"}</b></article>;
        })}
      </div></section>
      <section className="visual-learning-panel"><h2>Recently updated templates</h2>
        {data.recentTemplates.length ? <ul className="visual-learning-recent">{data.recentTemplates.map((template) => <li key={template.id}><b>{template.title}</b><span>{template.module.replaceAll("_", " ")} · {template.status.toLowerCase()} · v{template.version}</span><time dateTime={template.updatedAt}>{new Date(template.updatedAt).toLocaleString()}</time></li>)}</ul> : <p className="visual-learning-empty">No templates have been created.</p>}
      </section>
      <section className="visual-learning-panel"><h2>Recent administrative changes</h2>
        {data.auditEvents.length ? <ul className="visual-learning-recent">{data.auditEvents.map((event) => <li key={event.id}><b>{event.action.replaceAll("_", " ").toLowerCase()}</b><span>{event.targetType} · {event.targetId} · {event.actor.email}</span><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString()}</time></li>)}</ul> : <p className="visual-learning-empty">No changes recorded yet.</p>}
      </section>
    </>}
    {data && activeModule && <>
      <div className="visual-learning-type-grid">
        {currentModuleInfo.types.map((type) => <article className="visual-learning-panel" key={type.key}>
          <div className="visual-learning-panel-title"><div><small>{type.category}</small><h2>{type.label}</h2></div><b>{(data.modules.find((item) => item.id === activeModule)?.visualizationStates[type.key] ?? true) ? "Enabled" : "Disabled"}</b></div>
          <p>{currentModuleInfo.description}</p>
          <VisualizationPreview rendererKey={type.key} title={type.label} settings={data.modules.find((item) => item.id === activeModule)?.displaySettings ?? DEFAULT_VISUAL_DISPLAY_SETTINGS} compact />
        </article>)}
      </div>
      {moduleSettingsForm(activeModule)}
      {templateList()}
      {lessonAssignment()}
    </>}
    {data && section === "visualTemplates" && <>
      {templateList()}
      {lessonAssignment()}
    </>}
    {data && section === "visualSettings" && <>
      <section className="visual-learning-panel">
        <label className="visual-learning-field">Visualization module<select onChange={(event) => setSettingsModule(event.target.value as VisualizationModuleId)} value={settingsModule}>{VISUALIZATION_MODULES.map((module) => <option key={module.id} value={module.id}>{module.label}</option>)}</select></label>
      </section>
      {moduleSettingsForm(settingsModule)}
      <section className="visual-learning-panel"><h2>Subscription visibility</h2><p>Learning content currently inherits existing published-course and lesson visibility. There is no student subscription permission model in this codebase; developer/API subscription plans are intentionally not treated as student entitlements.</p></section>
    </>}
  </section>;
}
