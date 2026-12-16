import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getAdminSession } from "@/lib/auth";

// Layouts are cached and do not rerender on navigation (Next 16 auth guide),
// so the page must independently gate the admin UI it renders.
export default async function AdminPage() {
  if (!(await getAdminSession())) redirect("/login");
  return <AdminDashboard />;
}
