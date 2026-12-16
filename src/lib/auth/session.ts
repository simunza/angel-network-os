import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import {
  committeeMembers,
  networks,
  portfolioCompanyUsers,
  portfolioInvestors,
  sessions,
  users,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import type { Actor } from "@/lib/permissions";
import { SESSION_TTL_MS, generateOpaqueToken, hashToken } from "./tokens";

export const SESSION_COOKIE_NAME = "an_session";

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

export async function createSession(
  networkId: string,
  userId: string
): Promise<{ sessionId: string; expiresAt: Date }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const [created] = await db
    .insert(sessions)
    .values({
      networkId,
      userId,
      tokenHash,
      expiresAt,
    })
    .returning({ id: sessions.id });

  const cookieStore = await cookies();
  const { NODE_ENV } = getEnv();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return { sessionId: created.id, expiresAt };
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const [row] = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      userEmail: users.email,
      userName: users.name,
      userRole: users.role,
      userStatus: users.status,
      networkId: networks.id,
      networkName: networks.name,
      networkSlug: networks.slug,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .innerJoin(networks, eq(sessions.networkId, networks.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, now),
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
    sessionId: row.sessionId,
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
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function revokeAllUserSessions(
  networkId: string,
  userId: string
): Promise<void> {
  await db
    .delete(sessions)
    .where(and(eq(sessions.networkId, networkId), eq(sessions.userId, userId)));
}
