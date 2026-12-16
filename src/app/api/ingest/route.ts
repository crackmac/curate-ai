import { NextResponse, type NextRequest } from "next/server";
import { withRouteAccess } from "@/lib/auth";
import { runIngest } from "@/lib/ingest";

export const POST = withRouteAccess(async (request: NextRequest) => {
  try {
    const categoryParam = new URL(request.url).searchParams.get("category");
    const category =
      categoryParam && categoryParam !== "all" ? categoryParam : null;
    return NextResponse.json(await runIngest(category));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
});
