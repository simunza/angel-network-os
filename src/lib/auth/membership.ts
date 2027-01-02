import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "./client-ip";

/**
 * Lets a person into one network, and records it. Returns false when they
 * have no membership there, or a disabled one.
 */
export async function admitMember(
  networkId: string,
  authUserId: string,
  forwardedFor: string | null | undefined
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [member] = await tx
      .update(users)
      .set({ status: "active", lastSignInAt: now, updatedAt: now })
      .where(
        and(
          eq(users.networkId, networkId),
          eq(users.authUserId, authUserId),
          ne(users.status, "disabled")
        )
      )
      .returning({ id: users.id });
    if (!member) return false;

    await writeAuditLog(tx, {
      networkId,
      actorId: member.id,
      action: "auth.signed_in",
      entityType: "user",
      entityId: member.id,
      metadata: {},
      ipAddress: clientIp(forwardedFor),
    });
    return true;
  });
}
