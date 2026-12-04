import { performance } from "node:perf_hooks";
import type { UserRole } from "./auth-core.ts";

type Authorization = {
  status: 200 | 401 | 403;
  user: { id: string } | null;
};

export type RuntimePerformanceSample = {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  externalBytes: number;
  cpuUserMicroseconds: number;
  cpuSystemMicroseconds: number;
  uptimeSeconds: number;
};

type Dependencies = {
  authorize(request: Request, allowed: readonly UserRole[]): Promise<Authorization>;
  sample(): RuntimePerformanceSample;
};

export async function handleSuperAdminPerformance(request: Request, dependencies: Dependencies) {
  const startedAt = performance.now();
  const auth = await dependencies.authorize(request, ["SUPER_ADMIN"]);
  if (auth.status !== 200 || !auth.user) {
    const status = auth.status === 401 ? 401 : 403;
    return Response.json(
      {
        error: status === 401 ? "Sign in is required." : "Super Admin access is required.",
        code: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
      },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json({
    sampledAt: new Date().toISOString(),
    server: {
      ...dependencies.sample(),
      requestDurationMs: performance.now() - startedAt,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
