import { readJson } from "./request-body.ts";
import type { LearningProgressAction } from "./youtube-learning.ts";

type Authorization = { status: 200 | 401 | 403; user: { id: string } | null };
export const LEARNING_ROLES = ["USER", "DEVELOPER", "ADMIN", "SUPER_ADMIN"] as const;

function jsonError(error: string, status: number, code: string) {
  return Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

function isProgressAction(value: unknown): value is LearningProgressAction {
  return value === "VIEWED" || value === "COMPLETED" || value === "REOPENED";
}

export async function handleLearningProgressRequest(
  request: Request,
  dependencies: {
    isSameOrigin(request: Request): boolean;
    authorize(request: Request, allowed: typeof LEARNING_ROLES): Promise<Authorization>;
    saveProgress(userId: string, lessonId: string, action: LearningProgressAction): Promise<boolean>;
  },
) {
  if (!dependencies.isSameOrigin(request)) return jsonError("Request origin is not allowed.", 403, "INVALID_ORIGIN");
  const authorization = await dependencies.authorize(request, LEARNING_ROLES);
  if (authorization.status !== 200 || !authorization.user) {
    const status = authorization.status;
    return jsonError(status === 401 ? "Sign in to update learning progress." : "Learning access is not available for this account.", status, status === 401 ? "UNAUTHORIZED" : "FORBIDDEN");
  }
  const body = await readJson(request, 8_000);
  const action = body?.action;
  const lessonId = body?.lessonId;
  if (!body || !isProgressAction(action)
    || typeof lessonId !== "string" || !lessonId.trim() || lessonId.length > 80) {
    return jsonError("Provide a lesson and a supported progress action.", 422, "INVALID_PROGRESS");
  }
  const updated = await dependencies.saveProgress(authorization.user.id, lessonId, action);
  return updated
    ? Response.json({ saved: true }, { headers: { "Cache-Control": "no-store" } })
    : jsonError("This lesson is not available.", 404, "LESSON_NOT_FOUND");
}
