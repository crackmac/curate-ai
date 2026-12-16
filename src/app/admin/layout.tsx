import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";

// UX/navigation only: the page and every admin API independently enforce access.
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await getAdminSession())) redirect("/login");
  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <div className="mx-auto max-w-2xl px-4 py-8">{children}</div>
    </main>
  );
}
