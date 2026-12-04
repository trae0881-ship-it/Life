import type { Metadata } from "next";
import { getCurrentUser } from "@/server/auth";
import { notFound, redirect } from "next/navigation";
import KpLearningDashboard from "./KpLearningDashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "KP Learning & Research | LIFE Super Admin",
  robots: { index: false, follow: false },
};

export default async function KpLearningPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/super-login");
  if (user.role !== "SUPER_ADMIN") notFound();
  return <KpLearningDashboard userId={user.id} />;
}
