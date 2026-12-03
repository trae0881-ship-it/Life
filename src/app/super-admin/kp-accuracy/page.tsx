import type { Metadata } from "next";
import { getCurrentUser } from "@/server/auth";
import { notFound, redirect } from "next/navigation";
import KpAccuracyDashboard from "./KpAccuracyDashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "KP Accuracy Audit | LIFE Super Admin",
  robots: { index: false, follow: false },
};

export default async function KpAccuracyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/super-login");
  if (user.role !== "SUPER_ADMIN") notFound();
  return <KpAccuracyDashboard email={user.email} userId={user.id} />;
}
