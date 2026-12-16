import { NextResponse } from "next/server";
import { clearAdminSessionCookie, withRouteAccess } from "@/lib/auth";

export const POST = withRouteAccess(async () => {
  await clearAdminSessionCookie();
  return NextResponse.json({ ok: true });
});
