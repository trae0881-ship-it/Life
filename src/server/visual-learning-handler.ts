import type { UserRole } from "./auth-core.ts";

type Authorization = {
  status: 200 | 401 | 403;
  user: { id: string } | null;
};

export async function handleVisualLearningAuthorization(
  request: Request,
  authorize: (request: Request, allowed: readonly UserRole[]) => Promise<Authorization>,
  operation: (actorUserId: string) => Promise<Response>,
) {
  const authorization = await authorize(request, ["SUPER_ADMIN"]);
  if (authorization.status !== 200 || !authorization.user) {
    const status = authorization.status === 401 ? 401 : 403;
    return Response.json({
      error: status === 401 ? "Sign in is required." : "Super Admin access is required.",
      code: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
    }, { status, headers: { "Cache-Control": "no-store" } });
  }
  return operation(authorization.user.id);
}
