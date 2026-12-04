import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getCalculationAuditReport } from "@/server/calculation-audit";
import { handleCalculationAudit } from "@/server/calculation-audit-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return handleCalculationAudit(request, {
    authorize: requireRole,
    loadReport: () => getCalculationAuditReport(),
  });
}
