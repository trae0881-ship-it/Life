import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { handleSuperAdminPerformance } from "@/server/super-admin-performance-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return handleSuperAdminPerformance(request, {
    authorize: requireRole,
    sample() {
      const memory = process.memoryUsage();
      const cpu = process.cpuUsage();
      return {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        heapTotalBytes: memory.heapTotal,
        externalBytes: memory.external,
        cpuUserMicroseconds: cpu.user,
        cpuSystemMicroseconds: cpu.system,
        uptimeSeconds: process.uptime(),
      };
    },
  });
}
