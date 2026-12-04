type Authorization = { status: 200 | 401 | 403; user: { id: string } | null };

export async function handleCalculationAudit(
  request: Request,
  dependencies: {
    authorize(request: Request, allowed: readonly ["SUPER_ADMIN"]): Promise<Authorization>;
    loadReport(): unknown | Promise<unknown>;
  },
) {
  const authorization = await dependencies.authorize(request, ["SUPER_ADMIN"]);
  if (authorization.status !== 200 || !authorization.user) {
    return Response.json({
      error: authorization.status === 401 ? "Sign in is required." : "Super Admin access is required.",
      code: authorization.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN",
    }, { status: authorization.status, headers: { "Cache-Control": "no-store" } });
  }
  try {
    return Response.json(await dependencies.loadReport(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Calculation audit run failed.", {
      errorType: error instanceof Error ? error.constructor.name : "UnknownError",
    });
    return Response.json({
      error: "Calculation audit fixtures could not be evaluated.",
      code: "CALCULATION_AUDIT_UNAVAILABLE",
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
