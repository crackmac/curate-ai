import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { userPreferences } from "@/lib/db/schema";
import { nowTimestamp } from "@/lib/timestamps";
import { withRouteAccess } from "@/lib/auth";
import { eq } from "drizzle-orm";

const USER_ID = 1;

export const GET = withRouteAccess(async () => {
  try {
    const prefs = db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, USER_ID))
      .get();

    if (!prefs) {
      return NextResponse.json({ topics: [], contentTypes: [], digestSize: 20 });
    }

    return NextResponse.json({
      topics: JSON.parse(prefs.topics),
      contentTypes: JSON.parse(prefs.contentTypes),
      digestSize: prefs.digestSize,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
});

export const PUT = withRouteAccess(async (request: NextRequest) => {
  try {
    const body = (await request.json()) as {
      topics?: string[];
      contentTypes?: string[];
      digestSize?: number;
    };

    const updates: Record<string, unknown> = {
      updatedAt: nowTimestamp(),
    };
    if (body.topics !== undefined) updates.topics = JSON.stringify(body.topics);
    if (body.contentTypes !== undefined)
      updates.contentTypes = JSON.stringify(body.contentTypes);
    if (body.digestSize !== undefined) updates.digestSize = body.digestSize;

    db.update(userPreferences)
      .set(updates)
      .where(eq(userPreferences.userId, USER_ID))
      .run();

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
});
