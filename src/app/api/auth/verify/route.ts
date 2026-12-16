import { and, eq, gt, isNull } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users, verificationTokens } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { createSession } from "@/lib/auth/session";
import { hashToken, sanitizeNextPath } from "@/lib/auth/tokens";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token");
  const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));

  if (!token) {
    return NextResponse.redirect(new URL("/login?error=invalid", request.url));
  }

  const tokenHash = hashToken(token);
  const now = new Date();

  const verified = await db.transaction(async (tx) => {
    const [consumed] = await tx
      .update(verificationTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(verificationTokens.tokenHash, tokenHash),
          isNull(verificationTokens.usedAt),
          gt(verificationTokens.expiresAt, now)
        )
      )
      .returning({
        id: verificationTokens.id,
        networkId: verificationTokens.networkId,
        userId: verificationTokens.userId,
      });

    if (!consumed) return null;

    const [user] = await tx
      .select({
        id: users.id,
        networkId: users.networkId,
        status: users.status,
      })
      .from(users)
      .where(
        and(
          eq(users.id, consumed.userId),
          eq(users.networkId, consumed.networkId)
        )
      )
      .limit(1);

    if (!user || user.status === "disabled") return null;

    await tx
      .update(users)
      .set({
        status: "active",
        lastSignInAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await writeAuditLog(tx, {
      networkId: user.networkId,
      actorId: user.id,
      action: "auth.signed_in",
      entityType: "user",
      entityId: user.id,
      metadata: {},
      ipAddress:
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    });

    return user;
  });

  if (!verified) {
    return NextResponse.redirect(new URL("/login?error=invalid", request.url));
  }

  await createSession(verified.networkId, verified.id);
  return NextResponse.redirect(new URL(nextPath, request.url));
}
