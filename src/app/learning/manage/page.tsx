import { getCurrentUser } from "@/server/auth";
import { notFound, redirect } from "next/navigation";
import LearningManagement from "./LearningManagement";

export const dynamic = "force-dynamic";

export default async function LearningManagementPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") notFound();
  return <LearningManagement />;
}
