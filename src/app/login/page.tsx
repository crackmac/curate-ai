import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getAdminSession } from "@/lib/auth";

export default async function LoginPage() {
  if (await getAdminSession()) redirect("/settings");

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <div className="mx-auto max-w-sm px-4 py-24">
        <LoginForm />
      </div>
    </main>
  );
}
