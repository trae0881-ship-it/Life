import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getPrisma } from "@/server/db";
import { withUserScopedDatabase } from "@/server/kundali-storage";
import { isSameOriginMutation, jsonError, RequestBodyError } from "@/server/http";
import { checkRateLimit, requestRateLimitKey } from "@/server/rate-limit";
import { LEARNING_ROLES, handleLearningProgressRequest } from "@/server/learning-progress-handler";
import { parseYouTubeUrl, youtubeChannelUrl, youtubeSourceUrl } from "@/server/youtube-learning";
import { parseVisualDisplaySettings, resolveVisualDisplaySettings } from "@/presentation/visual-learning";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function denied(status: number) {
  return jsonError(status === 401 ? "Sign in to access learning content." : "Learning access is not available for this account.", status, status === 401 ? "UNAUTHORIZED" : "FORBIDDEN");
}

function errorResponse(error: unknown) {
  if (error instanceof RequestBodyError) {
    return jsonError(error.message, error.status, error.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON");
  }
  if (error instanceof Error && error.name === "LearningInputError") {
    return jsonError(error.message, 422, "INVALID_LEARNING_INPUT");
  }
  console.error("Learning API request failed.", {
    errorType: error instanceof Error ? error.constructor.name : "UnknownError",
    errorCode: error && typeof error === "object" && "code" in error && typeof error.code === "string" && /^P\d{4}$/.test(error.code)
      ? error.code : undefined,
  });
  return jsonError("Learning content is temporarily unavailable.", 503, "LEARNING_UNAVAILABLE");
}

export async function GET(request: NextRequest) {
  try {
    const authorization = await requireRole(request, LEARNING_ROLES);
    if (authorization.status !== 200 || !authorization.user) return denied(authorization.status);

    const result = await withUserScopedDatabase(authorization.user.id, async (transaction) => {
      const [courses, progress, visualizationSettings] = await Promise.all([
        transaction.learningCourse.findMany({
          where: { status: "PUBLISHED" },
          orderBy: [{ title: "asc" }, { id: "asc" }],
          select: {
            id: true,
            slug: true,
            title: true,
            description: true,
            topic: true,
            lessons: {
              where: { enabled: true },
              orderBy: [{ position: "asc" }, { id: "asc" }],
              select: {
                id: true,
                sourceType: true,
                youtubeVideoId: true,
                youtubePlaylistId: true,
                title: true,
                description: true,
                learningObjectives: true,
                topic: true,
                difficulty: true,
                position: true,
                channel: {
                  select: {
                    id: true,
                    youtubeChannelId: true,
                    handle: true,
                    title: true,
                    description: true,
                    enabled: true,
                  },
                },
                visualizations: {
                  where: { template: { status: "PUBLISHED" } },
                  orderBy: [{ position: "asc" }, { createdAt: "asc" }],
                  select: {
                    position: true,
                    learningExplanation: true,
                    template: {
                      select: {
                        id: true,
                        module: true,
                        rendererKey: true,
                        title: true,
                        educationalDescription: true,
                        displaySettings: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        transaction.learningProgress.findMany({
          where: { userId: authorization.user.id },
          select: { lessonId: true, completedAt: true, lastViewedAt: true },
        }),
        transaction.visualLearningModuleSetting.findMany({
          select: { module: true, enabled: true, visualizationStates: true, displaySettings: true },
        }),
      ]);
      const progressByLesson = new Map(progress.map((entry) => [entry.lessonId, entry]));
      const visualSettings = new Map(visualizationSettings.map((entry) => [entry.module, entry]));
      return {
        courses: courses.map((course) => ({
          ...course,
          lessons: course.lessons.map((lesson) => {
            const parsedSource = parseYouTubeUrl(youtubeSourceUrl(lesson));
            const channel = lesson.channel?.enabled
              ? { ...lesson.channel, url: youtubeChannelUrl(lesson.channel) }
              : null;
            const lessonProgress = progressByLesson.get(lesson.id);
            return {
              ...lesson,
              url: parsedSource.url,
              embedUrl: parsedSource.kind === "CHANNEL" ? null : parsedSource.embedUrl,
              channel,
              completedAt: lessonProgress?.completedAt?.toISOString() ?? null,
              lastViewedAt: lessonProgress?.lastViewedAt?.toISOString() ?? null,
              visualizations: lesson.visualizations.flatMap((entry) => {
                const settings = visualSettings.get(entry.template.module);
                const states = settings?.visualizationStates;
                if (states !== undefined && (!states || typeof states !== "object" || Array.isArray(states))) {
                  throw new Error("Stored visualization availability settings are invalid.");
                }
                const typeEnabled = states && typeof states === "object"
                  ? (states as Record<string, unknown>)[entry.template.rendererKey]
                  : undefined;
                if (typeEnabled !== undefined && typeof typeEnabled !== "boolean") {
                  throw new Error("Stored visualization availability setting is invalid.");
                }
                if (settings?.enabled === false || typeEnabled === false) return [];
                return [{
                  id: entry.template.id,
                  module: entry.template.module,
                  rendererKey: entry.template.rendererKey,
                  title: entry.template.title,
                  educationalDescription: entry.template.educationalDescription,
                  learningExplanation: entry.learningExplanation,
                  position: entry.position,
                  displaySettings: resolveVisualDisplaySettings(
                    parseVisualDisplaySettings(settings?.displaySettings),
                    parseVisualDisplaySettings(entry.template.displaySettings),
                  ),
                }];
              }),
            };
          }),
        })),
        channels: await transaction.youTubeChannel.findMany({
          where: { enabled: true },
          orderBy: [{ title: "asc" }, { id: "asc" }],
          select: {
            id: true,
            youtubeChannelId: true,
            handle: true,
            title: true,
            description: true,
          },
        }),
      };
    });

    const channels = result.channels.map((channel) => ({ ...channel, url: youtubeChannelUrl(channel) }));
    return Response.json({ courses: result.courses, channels }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(`learning-progress:${requestRateLimitKey(request)}`, 60, 60_000);
  if (!rate.allowed) return jsonError("Learning progress updates are temporarily rate-limited.", 429, "RATE_LIMITED");
  try {
    return await handleLearningProgressRequest(request, {
      isSameOrigin: isSameOriginMutation,
      authorize: requireRole,
      async saveProgress(userId, lessonId, action) {
        return withUserScopedDatabase(userId, async (transaction) => {
          const lesson = await transaction.learningLesson.findFirst({
            where: { id: lessonId, enabled: true, course: { status: "PUBLISHED" } },
            select: { id: true },
          });
          if (!lesson) return false;
          const now = new Date();
          const update = action === "VIEWED"
            ? { lastViewedAt: now }
            : { completedAt: action === "COMPLETED" ? now : null, lastViewedAt: now };
          await transaction.learningProgress.upsert({
            where: { userId_lessonId: { userId, lessonId } },
            create: {
              userId,
              lessonId,
              lastViewedAt: now,
              completedAt: action === "COMPLETED" ? now : null,
            },
            update,
            select: { id: true },
          });
          return true;
        });
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
