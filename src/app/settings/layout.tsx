import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";

// A user-experience redirect only: every settings data route enforces its own
// admin check, so a cached render of this layout leaks nothing.
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  if (!(await getAdminSession())) redirect("/login");
  return <>{children}</>;
}
