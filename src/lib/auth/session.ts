import { and, eq, inArray } from "drizzle-orm";
import { io } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/db";
import {
  committeeMembers,
  networks,
  portfolioCompanyUsers,
  portfolioInvestors,
  sessions,
  users,
} from "@/db/schema";
import type { Actor } from "@/lib/permissions";
import { getAuth } from "./better-auth";

export interface AuthenticatedSession {
  sessionId: string;
  actor: Actor;
  user: {
    id: string;
    email: string;
    name: string;
    role: Actor["role"];
  };
  network: {
    id: string;
    name: string;
    slug: string;
  };
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  // Better Auth reads the clock, which Next.js doesn't allow while prerendering.
  await io();
  const requestHeaders = await headers();
  const current = await getAuth()
    .api.getSession({
      headers: requestHeaders,
      query: { disableRefresh: true },
    })
    .catch((err: unknown) => {
      // The original error can hold the session token, and Next.js logs it.
      throw new Error(
        `Could not read the session: ${err instanceof Error ? err.name : "Error"}`
      );
    });
  if (!current) return null;

  const [row] = await db
    .select({
      userId: users.id,
      userEmail: users.email,
      userName: users.name,
      userRole: users.role,
      userStatus: users.status,
      networkId: networks.id,
      networkName: networks.name,
      networkSlug: networks.slug,
    })
    .from(users)
    .innerJoin(networks, eq(users.networkId, networks.id))
    .where(
      and(
        eq(users.networkId, current.session.networkId),
        eq(users.authUserId, current.session.userId),
        eq(users.status, "active")
      )
    )
    .limit(1);

  if (!row) return null;

  const [committees, portfolioCompanies, investedCompanies] = await Promise.all([
    db
      .select({ committeeId: committeeMembers.committeeId })
      .from(committeeMembers)
      .where(
        and(
          eq(committeeMembers.networkId, row.networkId),
          eq(committeeMembers.userId, row.userId)
        )
      ),
    db
      .select({ portfolioCompanyId: portfolioCompanyUsers.portfolioCompanyId })
      .from(portfolioCompanyUsers)
      .where(
        and(
          eq(portfolioCompanyUsers.networkId, row.networkId),
          eq(portfolioCompanyUsers.userId, row.userId)
        )
      ),
    db
      .select({ portfolioCompanyId: portfolioInvestors.portfolioCompanyId })
      .from(portfolioInvestors)
      .where(
        and(
          eq(portfolioInvestors.networkId, row.networkId),
          eq(portfolioInvestors.userId, row.userId)
        )
      ),
  ]);

  const actor: Actor = {
    id: row.userId,
    networkId: row.networkId,
    role: row.userRole,
    status: row.userStatus,
    committeeIds: committees.map((c) => c.committeeId),
    portfolioCompanyIds: portfolioCompanies.map((p) => p.portfolioCompanyId),
    investedCompanyIds: investedCompanies.map((i) => i.portfolioCompanyId),
  };

  return {
    sessionId: current.session.id,
    actor,
    user: {
      id: row.userId,
      email: row.userEmail,
      name: row.userName,
      role: row.userRole,
    },
    network: {
      id: row.networkId,
      name: row.networkName,
      slug: row.networkSlug,
    },
  };
}

export async function revokeCurrentSession(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
}

/** Call this in the same step that disables a user or changes their email. */
export async function revokeAllUserSessions(
  networkId: string,
  userId: string
): Promise<void> {
  await db.delete(sessions).where(
    and(
      eq(sessions.networkId, networkId),
      inArray(
        sessions.authUserId,
        db
          .select({ id: users.authUserId })
          .from(users)
          .where(and(eq(users.id, userId), eq(users.networkId, networkId)))
      )
    )
  );
}
