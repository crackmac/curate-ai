import { NextResponse } from "next/server";
import { getAdminSession, withRouteAccess } from "@/lib/auth";

export const GET = withRouteAccess(async () => {
  const authenticated = await getAdminSession();
  return NextResponse.json(
    { authenticated },
    { headers: { "Cache-Control": "no-store" } },
  );
});
