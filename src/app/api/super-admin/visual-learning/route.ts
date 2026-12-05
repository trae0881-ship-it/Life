import { NextRequest } from "next/server";
import { Prisma } from "../../../../../generated/prisma/client";
import { requireRole } from "@/server/auth";
import { getPrisma } from "@/server/db";
import { isSameOriginMutation, jsonError, readJson, RequestBodyError } from "@/server/http";
import { checkRateLimit, requestRateLimitKey } from "@/server/rate-limit";
import { handleVisualLearningAuthorization } from "@/server/visual-learning-handler";
import {
  VISUALIZATION_MODULES,
  VisualLearningInputError,
  isVisualizationModule,
  isVisualizationType,
  parseVisualDisplaySettings,
  parseVisualLearningAction,
  type VisualLearningAction,
  type VisualModuleSettingsInput,
  type VisualTemplateInput,
} from "@/presentation/visual-learning";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function queryInput(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rawPage = params.get("page") ?? "1";
  const rawLessonPage = params.get("lessonPage") ?? "1";
  const rawAssignmentPage = params.get("assignmentPage") ?? "1";
  const rawRevisionPage = params.get("revisionPage") ?? "1";
  const page = Number(rawPage);
  const lessonPage = Number(rawLessonPage);
  const assignmentPage = Number(rawAssignmentPage);
  const revisionPage = Number(rawRevisionPage);
  const moduleValue = params.get("module");
  const templateId = params.get("templateId") ?? "";
  const query = params.get("q")?.trim() ?? "";
  const lessonQuery = params.get("lessonQ")?.trim() ?? "";
  if (!/^[1-9]\d{0,4}$/.test(rawPage) || !Number.isSafeInteger(page)
    || !/^[1-9]\d{0,4}$/.test(rawLessonPage) || !Number.isSafeInteger(lessonPage)
    || !/^[1-9]\d{0,4}$/.test(rawAssignmentPage) || !Number.isSafeInteger(assignmentPage)
    || !/^[1-9]\d{0,4}$/.test(rawRevisionPage) || !Number.isSafeInteger(revisionPage)
    || (moduleValue && !isVisualizationModule(moduleValue))
    || templateId.length > 80
    || query.length > 100 || lessonQuery.length > 100) return null;
  return {
    page: Math.min(page, 10000),
    lessonPage: Math.min(lessonPage, 10000),
    assignmentPage: Math.min(assignmentPage, 10000),
    revisionPage: Math.min(revisionPage, 10000),
    module: moduleValue as VisualTemplateInput["module"] | null,
    templateId,
    query,
    lessonQuery,
  };
}

function dbError(error: unknown) {
  if (error instanceof RequestBodyError) {
    return jsonError(error.message, error.status, error.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON");
  }
  if (error instanceof VisualLearningInputError) return jsonError(error.message, 422, "INVALID_VISUAL_LEARNING_INPUT");
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "P2002") return jsonError("That template slug or lesson assignment already exists.", 409, "VISUAL_LEARNING_CONFLICT");
    if (error.code === "P2025") return jsonError("The requested visual learning record no longer exists.", 404, "VISUAL_LEARNING_RECORD_NOT_FOUND");
    if (error.code === "P2003") return jsonError("The selected course, lesson, template, or administrator is unavailable.", 409, "VISUAL_LEARNING_RELATION_CONFLICT");
  }
  console.error("Visual learning management request failed.", {
    errorType: error instanceof Error ? error.constructor.name : "UnknownError",
    errorCode: error && typeof error === "object" && "code" in error
      && typeof error.code === "string" && /^P\d{4}$/.test(error.code) ? error.code : undefined,
  });
  return jsonError("Visual learning management is temporarily unavailable. Verify that its additive migration has been applied.", 503, "VISUAL_LEARNING_UNAVAILABLE");
}

export async function GET(request: NextRequest) {
  return handleVisualLearningAuthorization(request, requireRole, async () => {
    const filters = queryInput(request);
    if (!filters) return jsonError("Visualization filters or page are invalid.", 400, "INVALID_FILTER");
    try {
      const prisma = getPrisma();
      const templateWhere = {
        ...(filters.module ? { module: filters.module } : {}),
        ...(filters.query ? { OR: [
          { title: { contains: filters.query, mode: "insensitive" as const } },
          { category: { contains: filters.query, mode: "insensitive" as const } },
          { slug: { contains: filters.query, mode: "insensitive" as const } },
        ] } : {}),
      };
      const lessonWhere = filters.lessonQuery ? { OR: [
        { title: { contains: filters.lessonQuery, mode: "insensitive" as const } },
        { course: { title: { contains: filters.lessonQuery, mode: "insensitive" as const } } },
      ] } : {};
      const templateSkip = (filters.page - 1) * 10;
      const lessonSkip = (filters.lessonPage - 1) * 50;
      const [
        settingsRows,
        templates,
        totalTemplates,
        moduleTemplateCounts,
        publishedTemplates,
        draftTemplates,
        publishedDiagrams,
        recentTemplates,
        lessonOptions,
        lessonTotal,
        auditEvents,
        assignments,
        assignmentTotal,
        templateRevisions,
        revisionTotal,
      ] = await Promise.all([
        prisma.visualLearningModuleSetting.findMany(),
        prisma.visualizationTemplate.findMany({
          where: templateWhere,
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          skip: templateSkip,
          take: 10,
          include: {
            _count: { select: { lessons: true, revisions: true } },
            lessons: {
              take: 5,
              orderBy: [{ position: "asc" }, { createdAt: "asc" }],
              select: {
                lessonId: true,
                position: true,
                learningExplanation: true,
                lesson: { select: { title: true, course: { select: { title: true } } } },
              },
            },
            revisions: {
              take: 3,
              orderBy: [{ version: "desc" }],
              select: { version: true, action: true, createdAt: true, actor: { select: { email: true } } },
            },
          },
        }),
        prisma.visualizationTemplate.count({ where: templateWhere }),
        prisma.visualizationTemplate.groupBy({ by: ["module"], _count: { _all: true } }),
        prisma.visualizationTemplate.count({ where: { status: "PUBLISHED" } }),
        prisma.visualizationTemplate.count({ where: { status: "DRAFT" } }),
        prisma.learningLessonVisualization.count({
          where: { template: { status: "PUBLISHED" }, lesson: { enabled: true, course: { status: "PUBLISHED" } } },
        }),
        prisma.visualizationTemplate.findMany({
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: 5,
          select: { id: true, title: true, module: true, status: true, version: true, updatedAt: true },
        }),
        prisma.learningLesson.findMany({
          where: lessonWhere,
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          skip: lessonSkip,
          take: 50,
          select: { id: true, title: true, enabled: true, course: { select: { id: true, title: true, status: true } } },
        }),
        prisma.learningLesson.count({ where: lessonWhere }),
        prisma.visualLearningAuditLog.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 20,
          select: { id: true, actor: { select: { email: true } }, action: true, targetType: true, targetId: true, createdAt: true },
        }),
        filters.templateId
          ? prisma.learningLessonVisualization.findMany({
            where: { templateId: filters.templateId },
            orderBy: [{ position: "asc" }, { lessonId: "asc" }],
            skip: (filters.assignmentPage - 1) * 20,
            take: 20,
            select: {
              lessonId: true,
              templateId: true,
              position: true,
              learningExplanation: true,
              lesson: { select: { title: true, course: { select: { title: true } } } },
            },
          })
          : Promise.resolve([]),
        filters.templateId
          ? prisma.learningLessonVisualization.count({ where: { templateId: filters.templateId } })
          : Promise.resolve(0),
        filters.templateId
          ? prisma.visualizationTemplateRevision.findMany({
            where: { templateId: filters.templateId },
            orderBy: [{ version: "desc" }],
            skip: (filters.revisionPage - 1) * 20,
            take: 20,
            select: { version: true, action: true, snapshot: true, createdAt: true, actor: { select: { email: true } } },
          })
          : Promise.resolve([]),
        filters.templateId
          ? prisma.visualizationTemplateRevision.count({ where: { templateId: filters.templateId } })
          : Promise.resolve(0),
      ]);
      const settingsByModule = new Map(settingsRows.map((row) => [row.module, row]));
      const modules = VISUALIZATION_MODULES.map((module) => {
        const row = settingsByModule.get(module.id);
        const displaySettings = parseVisualDisplaySettings(row?.displaySettings);
        const storedStates = row?.visualizationStates;
        if (storedStates !== undefined && (!isRecord(storedStates)
          || Object.entries(storedStates).some(([key, enabled]) => !isVisualizationType(module.id, key) || typeof enabled !== "boolean"))) {
          throw new Error("Stored visualization states are invalid.");
        }
        if (row?.defaultVisualizationType && !isVisualizationType(module.id, row.defaultVisualizationType)) {
          throw new Error("Stored default visualization type is invalid.");
        }
        return {
          ...module,
          enabled: row?.enabled ?? true,
          visualizationStates: storedStates ?? {},
          displaySettings,
          defaultVisualizationType: row?.defaultVisualizationType ?? null,
          updatedAt: row?.updatedAt?.toISOString() ?? null,
        };
      });
      return Response.json({
        dashboard: {
          availableVisualizations: VISUALIZATION_MODULES.reduce((sum, module) => sum + module.types.length, 0),
          publishedTemplates,
          draftTemplates,
          publishedDiagrams,
          failedVisualizationTests: null,
          renderingErrors: null,
          renderingPerformanceMs: null,
        },
        modules,
        moduleTemplateCounts: moduleTemplateCounts.map((entry) => ({ module: entry.module, count: entry._count._all })),
        templates,
        totalTemplates,
        page: filters.page,
        pageCount: Math.max(1, Math.ceil(totalTemplates / 10)),
        recentTemplates,
        lessons: lessonOptions,
        lessonTotal,
        lessonPage: filters.lessonPage,
        lessonPageCount: Math.max(1, Math.ceil(lessonTotal / 50)),
        assignments,
        assignmentTotal,
        assignmentPage: filters.assignmentPage,
        assignmentPageCount: Math.max(1, Math.ceil(assignmentTotal / 20)),
        templateRevisions,
        revisionTotal,
        revisionPage: filters.revisionPage,
        revisionPageCount: Math.max(1, Math.ceil(revisionTotal / 20)),
        auditEvents,
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return dbError(error);
    }
  });
}

function snapshotForTemplate(template: Omit<VisualTemplateInput, "id"> & {
  id: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  version: number;
}) {
  return {
    id: template.id,
    slug: template.slug,
    module: template.module,
    category: template.category,
    rendererKey: template.rendererKey,
    title: template.title,
    educationalDescription: template.educationalDescription,
    displaySettings: template.displaySettings,
    status: template.status,
    version: template.version,
  } satisfies Prisma.InputJsonObject;
}

async function saveTemplate(action: Extract<VisualLearningAction, { action: "save-template" }>, actorId: string) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    const existing = action.template.id
      ? await transaction.visualizationTemplate.findUnique({ where: { id: action.template.id } })
      : null;
    if (action.template.id && !existing) return null;
    const version = (existing?.version ?? 0) + 1;
    const { id: _id, ...templateData } = action.template;
    const saved = existing
      ? await transaction.visualizationTemplate.update({
        where: { id: existing.id },
        data: { ...templateData, status: "DRAFT", version, updatedByUserId: actorId },
      })
      : await transaction.visualizationTemplate.create({
        data: { ...templateData, status: "DRAFT", version, createdByUserId: actorId, updatedByUserId: actorId },
      });
    await transaction.visualizationTemplateRevision.create({
      data: {
        templateId: saved.id,
        version,
        action: "DRAFT_SAVED",
        snapshot: snapshotForTemplate({ ...action.template, id: saved.id, status: saved.status, version }),
        actorId,
      },
    });
    await transaction.visualLearningAuditLog.create({
      data: { actorUserId: actorId, action: existing ? "TEMPLATE_UPDATED" : "TEMPLATE_CREATED", targetType: "TEMPLATE", targetId: saved.id, details: { version, status: saved.status } },
    });
    return { id: saved.id, status: saved.status, version };
  });
}

async function changeTemplateStatus(id: string, status: "PUBLISHED" | "ARCHIVED", actorId: string) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.visualizationTemplate.findUnique({ where: { id } });
    if (!existing) return null;
    const version = existing.version + 1;
    const saved = await transaction.visualizationTemplate.update({
      where: { id },
      data: { status, version, updatedByUserId: actorId },
    });
    await transaction.visualizationTemplateRevision.create({
      data: {
        templateId: saved.id,
        version,
        action: status === "PUBLISHED" ? "PUBLISHED" : "ARCHIVED",
        snapshot: snapshotForTemplate({
          id: saved.id,
          slug: saved.slug,
          module: saved.module,
          category: saved.category,
          rendererKey: saved.rendererKey,
          title: saved.title,
          educationalDescription: saved.educationalDescription,
          displaySettings: parseVisualDisplaySettings(saved.displaySettings),
          status: saved.status,
          version,
        }),
        actorId,
      },
    });
    await transaction.visualLearningAuditLog.create({
      data: { actorUserId: actorId, action: status === "PUBLISHED" ? "TEMPLATE_PUBLISHED" : "TEMPLATE_ARCHIVED", targetType: "TEMPLATE", targetId: id, details: { version, status } },
    });
    return { id: saved.id, status: saved.status, version };
  });
}

async function saveModuleSettings(settings: VisualModuleSettingsInput, actorId: string) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    const saved = await transaction.visualLearningModuleSetting.upsert({
      where: { module: settings.module },
      create: {
        module: settings.module,
        enabled: settings.enabled,
        visualizationStates: settings.visualizationStates,
        displaySettings: settings.displaySettings,
        defaultVisualizationType: settings.defaultVisualizationType,
        updatedByUserId: actorId,
      },
      update: {
        enabled: settings.enabled,
        visualizationStates: settings.visualizationStates,
        displaySettings: settings.displaySettings,
        defaultVisualizationType: settings.defaultVisualizationType,
        updatedByUserId: actorId,
      },
    });
    await transaction.visualLearningAuditLog.create({
      data: {
        actorUserId: actorId,
        action: "MODULE_SETTINGS_UPDATED",
        targetType: "MODULE",
        targetId: settings.module,
        details: { enabled: saved.enabled, defaultVisualizationType: saved.defaultVisualizationType },
      },
    });
    return { module: saved.module, enabled: saved.enabled };
  });
}

async function assignLesson(
  action: Extract<VisualLearningAction, { action: "assign-lesson" }>,
  actorId: string,
) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    const assignment = await transaction.learningLessonVisualization.upsert({
      where: { lessonId_templateId: { lessonId: action.lessonId, templateId: action.templateId } },
      create: {
        lessonId: action.lessonId,
        templateId: action.templateId,
        position: action.position,
        learningExplanation: action.learningExplanation,
        createdByUserId: actorId,
        updatedByUserId: actorId,
      },
      update: { position: action.position, learningExplanation: action.learningExplanation, updatedByUserId: actorId },
      select: { lessonId: true, templateId: true, position: true },
    });
    await transaction.visualLearningAuditLog.create({
      data: {
        actorUserId: actorId,
        action: "LESSON_VISUALIZATION_ASSIGNED",
        targetType: "LESSON_VISUALIZATION",
        targetId: `${assignment.lessonId}:${assignment.templateId}`,
        details: { position: assignment.position },
      },
    });
    return assignment;
  });
}

async function removeLessonAssignment(
  action: Extract<VisualLearningAction, { action: "remove-lesson-assignment" }>,
  actorId: string,
) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    await transaction.learningLessonVisualization.delete({
      where: { lessonId_templateId: { lessonId: action.lessonId, templateId: action.templateId } },
    });
    await transaction.visualLearningAuditLog.create({
      data: {
        actorUserId: actorId,
        action: "LESSON_VISUALIZATION_UNASSIGNED",
        targetType: "LESSON_VISUALIZATION",
        targetId: `${action.lessonId}:${action.templateId}`,
        details: {},
      },
    });
    return { removed: true };
  });
}

async function setLessonEnabled(lessonId: string, enabled: boolean, actorId: string) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    const lesson = await transaction.learningLesson.update({
      where: { id: lessonId },
      data: { enabled, updatedByUserId: actorId },
      select: { id: true, enabled: true },
    });
    await transaction.visualLearningAuditLog.create({
      data: {
        actorUserId: actorId,
        action: enabled ? "LESSON_ENABLED" : "LESSON_DISABLED",
        targetType: "LESSON",
        targetId: lesson.id,
        details: { enabled: lesson.enabled },
      },
    });
    return lesson;
  });
}

async function setCourseStatus(courseId: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED", actorId: string) {
  const prisma = getPrisma();
  return prisma.$transaction(async (transaction) => {
    const course = await transaction.learningCourse.update({
      where: { id: courseId },
      data: { status, updatedByUserId: actorId },
      select: { id: true, status: true },
    });
    await transaction.visualLearningAuditLog.create({
      data: {
        actorUserId: actorId,
        action: "COURSE_STATUS_CHANGED",
        targetType: "COURSE",
        targetId: course.id,
        details: { status: course.status },
      },
    });
    return course;
  });
}

async function applyAction(action: VisualLearningAction, actorId: string) {
  if (action.action === "save-template") return saveTemplate(action, actorId);
  if (action.action === "publish-template") return changeTemplateStatus(action.id, "PUBLISHED", actorId);
  if (action.action === "archive-template") return changeTemplateStatus(action.id, "ARCHIVED", actorId);
  if (action.action === "save-module-settings") return saveModuleSettings(action.settings, actorId);
  if (action.action === "assign-lesson") return assignLesson(action, actorId);
  if (action.action === "remove-lesson-assignment") return removeLessonAssignment(action, actorId);
  if (action.action === "set-lesson-enabled") return setLessonEnabled(action.lessonId, action.enabled, actorId);
  if (action.action === "set-course-status") return setCourseStatus(action.courseId, action.status, actorId);
  throw new Error("Unsupported visual learning action.");
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin is not allowed.", 403, "INVALID_ORIGIN");
  const rate = checkRateLimit(`visual-learning:${requestRateLimitKey(request)}`, 30, 60_000);
  if (!rate.allowed) return jsonError("Visual learning changes are temporarily rate-limited.", 429, "RATE_LIMITED");
  return handleVisualLearningAuthorization(request, requireRole, async (actorId) => {
    try {
      const body = await readJson(request, 20_000);
      const action = parseVisualLearningAction(body);
      const result = await applyAction(action, actorId);
      if (result === null) return jsonError("The requested template no longer exists.", 404, "VISUAL_LEARNING_RECORD_NOT_FOUND");
      return Response.json(result, {
        status: action.action === "save-template" && action.template.id === null ? 201 : 200,
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      return dbError(error);
    }
  });
}
