import { getCurrentUser } from "@/server/auth";
import { redirect } from "next/navigation";
import LearningWorkspace from "./LearningWorkspace";

export const dynamic = "force-dynamic";

export default async function LearningPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <LearningWorkspace canManage={user.role === "ADMIN" || user.role === "SUPER_ADMIN"} />;
}
