import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getPrisma } from "@/server/db";
import { isSameOriginMutation, jsonError, readJson, RequestBodyError } from "@/server/http";
import { checkRateLimit, requestRateLimitKey } from "@/server/rate-limit";
import {
  LearningInputError,
  parseLearningChannel,
  parseLearningCourse,
  parseLearningLesson,
  youtubeChannelUrl,
  youtubeSourceUrl,
} from "@/server/youtube-learning";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MANAGER_ROLES = ["ADMIN", "SUPER_ADMIN"] as const;

function denied(status: number) {
  return jsonError(status === 401 ? "Sign in is required." : "Administrator access is required.", status, status === 401 ? "UNAUTHORIZED" : "FORBIDDEN");
}

function errorResponse(error: unknown) {
  if (error instanceof RequestBodyError) {
    return jsonError(error.message, error.status, error.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON");
  }
  if (error instanceof LearningInputError) return jsonError(error.message, 422, "INVALID_LEARNING_INPUT");
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "P2002") return jsonError("That slug or YouTube source is already in use.", 409, "DUPLICATE_LEARNING_CONTENT");
    if (error.code === "P2025") return jsonError("The requested learning record no longer exists.", 404, "LEARNING_RECORD_NOT_FOUND");
    if (error.code === "P2003") return jsonError("The selected course or channel is no longer available.", 409, "LEARNING_RELATION_CONFLICT");
  }
  console.error("Learning management API request failed.", {
    errorType: error instanceof Error ? error.constructor.name : "UnknownError",
    errorCode: error && typeof error === "object" && "code" in error && typeof error.code === "string" && /^P\d{4}$/.test(error.code)
      ? error.code : undefined,
  });
  return jsonError("Learning management is temporarily unavailable.", 503, "LEARNING_MANAGEMENT_UNAVAILABLE");
}

export async function GET(request: NextRequest) {
  try {
    const authorization = await requireRole(request, MANAGER_ROLES);
    if (authorization.status !== 200) return denied(authorization.status);
    const prisma = getPrisma();
    const [courses, channels] = await Promise.all([
      prisma.learningCourse.findMany({
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        include: {
          lessons: {
            orderBy: [{ position: "asc" }, { id: "asc" }],
            include: { channel: true },
          },
        },
      }),
      prisma.youTubeChannel.findMany({ orderBy: [{ title: "asc" }, { id: "asc" }] }),
    ]);
    return Response.json({
      courses: courses.map((course) => ({
        ...course,
        lessons: course.lessons.map((lesson) => ({ ...lesson, url: youtubeSourceUrl(lesson) })),
      })),
      channels: channels.map((channel) => ({ ...channel, url: youtubeChannelUrl(channel) })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin is not allowed.", 403, "INVALID_ORIGIN");
  const rate = checkRateLimit(`learning-management:${requestRateLimitKey(request)}`, 30, 60_000);
  if (!rate.allowed) return jsonError("Learning content changes are temporarily rate-limited.", 429, "RATE_LIMITED");

  try {
    const authorization = await requireRole(request, MANAGER_ROLES);
    if (authorization.status !== 200 || !authorization.user) return denied(authorization.status);
    const body = await readJson(request, 20_000);
    if (!body || typeof body.action !== "string") {
      return jsonError("Choose a supported learning management action.", 422, "INVALID_ACTION");
    }
    const prisma = getPrisma();
    const actorUserId = authorization.user.id;

    if (body.action === "save-course") {
      const course = parseLearningCourse(body.course);
      const { id, ...data } = course;
      const saved = id
        ? await prisma.learningCourse.update({
          where: { id },
          data: { ...data, updatedByUserId: actorUserId },
          select: { id: true },
        })
        : await prisma.learningCourse.create({
          data: { ...data, createdByUserId: actorUserId, updatedByUserId: actorUserId },
          select: { id: true },
        });
      return Response.json({ id: saved.id }, { status: id ? 200 : 201 });
    }

    if (body.action === "save-channel") {
      const channel = parseLearningChannel(body.channel);
      const { id, ...data } = channel;
      const saved = id
        ? await prisma.youTubeChannel.update({
          where: { id },
          data,
          select: { id: true },
        })
        : await prisma.youTubeChannel.create({
          data: { ...data, createdByUserId: actorUserId },
          select: { id: true },
        });
      return Response.json({ id: saved.id }, { status: id ? 200 : 201 });
    }

    if (body.action === "save-lesson") {
      const lesson = parseLearningLesson(body.lesson);
      const { id, ...data } = lesson;
      const saved = id
        ? await prisma.learningLesson.update({
          where: { id },
          data: { ...data, updatedByUserId: actorUserId },
          select: { id: true },
        })
        : await prisma.learningLesson.create({
          data: { ...data, createdByUserId: actorUserId, updatedByUserId: actorUserId },
          select: { id: true },
        });
      return Response.json({ id: saved.id }, { status: id ? 200 : 201 });
    }

    if (body.action === "disable-course" || body.action === "disable-channel" || body.action === "disable-lesson") {
      if (typeof body.id !== "string" || !body.id.trim() || body.id.length > 80) {
        return jsonError("A learning record ID is required.", 422, "INVALID_RECORD_ID");
      }
      if (body.action === "disable-course") {
        await prisma.learningCourse.update({ where: { id: body.id }, data: { status: "ARCHIVED", updatedByUserId: actorUserId } });
      } else if (body.action === "disable-channel") {
        await prisma.youTubeChannel.update({ where: { id: body.id }, data: { enabled: false } });
      } else {
        await prisma.learningLesson.update({ where: { id: body.id }, data: { enabled: false, updatedByUserId: actorUserId } });
      }
      return Response.json({ disabled: true });
    }

    return jsonError("Choose a supported learning management action.", 422, "INVALID_ACTION");
  } catch (error) {
    return errorResponse(error);
  }
}
