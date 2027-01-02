import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { getAuth } from "./better-auth";
import { clientIp } from "./client-ip";
import { resolvePublicNetwork } from "./tenant";

/** Emails a sign-in link if the address belongs to a member of this network. */
export async function sendSignInLink(
  email: string,
  nextPath: string,
  headers: Headers
): Promise<void> {
  const network = await resolvePublicNetwork(headers.get("host"));
  if (!network) return;

  const [member] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.networkId, network.id),
        eq(users.email, email),
        ne(users.status, "disabled")
      )
    )
    .limit(1);
  if (!member) return;

  await getAuth().api.signInMagicLink({
    body: { email, metadata: { next: nextPath } },
    headers,
  });
  await writeAuditLog(db, {
    networkId: network.id,
    actorId: member.id,
    action: "auth.magic_link_requested",
    entityType: "user",
    entityId: member.id,
    metadata: {},
    ipAddress: clientIp(headers.get("x-forwarded-for")),
  });
}

/** Uses up a sign-in link and sets the session cookie. */
export async function redeemSignInLink(
  token: string,
  headers: Headers
): Promise<boolean> {
  try {
    await getAuth().api.magicLinkVerify({ query: { token }, headers });
    return true;
  } catch (err) {
    // Better Auth reports a bad link by throwing a redirect.
    if (!(err instanceof Error && "status" in err && err.status === "FOUND")) {
      console.error(
        `[auth] sign-in failed: ${err instanceof Error ? err.name : "Error"}`
      );
    }
    return false;
  }
}
