import { getCurrentUser } from "@/server/auth";
import { notFound, redirect } from "next/navigation";
import CalculationAuditDashboard from "./CalculationAuditDashboard";

export const dynamic = "force-dynamic";

export default async function CalculationAuditPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/super-login");
  if (user.role !== "SUPER_ADMIN") notFound();
  return <CalculationAuditDashboard />;
}
