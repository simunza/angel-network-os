import { inspect } from "node:util";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

const state = vi.hoisted(() => ({
  requestHeaders: new Headers(),
  jar: new Map<string, { value: string; options: Record<string, unknown> }>(),
  sent: [] as { toEmail: string; networkName: string; signInUrl: string }[],
}));

vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => state.requestHeaders,
  cookies: async () => ({
    set: (name: string, value: string, options: Record<string, unknown>) => {
      state.jar.set(name, { value, options });
    },
  }),
}));
vi.mock("@/lib/auth/mailer", () => ({
  sendMagicLinkEmail: async (mail: (typeof state.sent)[number]) => {
    state.sent.push(mail);
    return { delivered: true, provider: "smtp", messageId: null };
  },
}));

import { db, getSql } from "@/db";
import {
  auditLogs,
  authUsers,
  authVerifications,
  sessions,
  users,
} from "@/db/schema";
import { getAuth } from "@/lib/auth/better-auth";
import { ensureAuthUser } from "@/lib/auth/people";
import {
  getCurrentSession,
  revokeAllUserSessions,
  revokeCurrentSession,
} from "@/lib/auth/session";
import { redeemSignInLink, sendSignInLink } from "@/lib/auth/sign-in";
import { createTestNetwork, createTestUser } from "./helpers";

afterAll(() => getSql().end());
beforeEach(() => {
  state.sent.length = 0;
  state.jar.clear();
});

const from = (slug: string, cookie?: string) =>
  new Headers({
    host: `${slug}.localhost:3000`,
    "x-forwarded-for": "203.0.113.7",
    ...(cookie ? { cookie } : {}),
  });

async function requestLink(email: string, slug: string, next = "/") {
  const before = state.sent.length;
  await sendSignInLink(email, next, from(slug));
  return state.sent.length > before ? new URL(state.sent[before].signInUrl) : null;
}

async function signIn(email: string, slug: string) {
  const link = await requestLink(email, slug);
  const token = link?.searchParams.get("token") ?? "";
  state.jar.clear();
  const ok = await redeemSignInLink(token, from(slug));
  const session = state.jar.get("angel-network.session_token");
  return {
    ok,
    token,
    options: session?.options,
    cookie: session
      ? `angel-network.session_token=${encodeURIComponent(session.value)}`
      : undefined,
  };
}

async function whoIs(slug: string, cookie?: string) {
  state.requestHeaders = from(slug, cookie);
  return getCurrentSession();
}

/** Ama belongs to two networks with one email address. */
async function twoNetworks(name: string) {
  const email = `${name}@example.org`;
  const a = await createTestNetwork(`${name}-a`);
  const b = await createTestNetwork(`${name}-b`);
  const inA = await createTestUser(a.id, email, "admin");
  const inB = await createTestUser(b.id, email, "member");
  return { email, a, b, inA, inB };
}

describe("sign-in", () => {
  it("normalizes email case and whitespace in ensureAuthUser", async () => {
    const id1 = await db.transaction((tx) =>
      ensureAuthUser(tx, " Ama@Example.org ")
    );
    const id2 = await db.transaction((tx) =>
      ensureAuthUser(tx, "ama@example.org")
    );
    expect(id1).toBe(id2);
    expect(
      await db.select().from(authUsers).where(eq(authUsers.email, "ama@example.org"))
    ).toHaveLength(1);
  });

  it("gives a session only for the network signed in to", async () => {
    const { email, a, b, inA, inB } = await twoNetworks("ama");
    expect(await db.select().from(authUsers).where(eq(authUsers.email, email))).toHaveLength(1);

    const first = await signIn(email, "ama-a");
    expect(first.ok).toBe(true);
    const inFirst = await whoIs("ama-a", first.cookie);
    expect(inFirst?.actor).toMatchObject({ id: inA.userId, networkId: a.id, role: "admin" });

    const second = await signIn(email, "ama-b");
    const inSecond = await whoIs("ama-b", second.cookie);
    expect(inSecond?.actor).toMatchObject({ id: inB.userId, networkId: b.id, role: "member" });

    // The network comes from the session, not from the address bar.
    expect((await whoIs("ama-b", first.cookie))?.actor.networkId).toBe(a.id);
  });

  it("stores a hashed token, for 15 minutes, and links to the network's address", async () => {
    await twoNetworks("ben");
    const link = await requestLink("ben@example.org", "ben-a", "/deals?sort=oldest");
    expect(link?.origin).toBe("http://ben-a.localhost:3000");
    expect(link?.pathname).toBe("/login/confirm");
    expect(link?.searchParams.get("next")).toBe("/deals?sort=oldest");
    const token = link!.searchParams.get("token")!;
    const rows = await db.select().from(authVerifications);
    const row = rows.find((r) => r.value.includes("ben@example.org"))!;
    expect(JSON.stringify(rows)).not.toContain(token);
    const minutes = (row.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
  });

  it("uses a link once, even when it is used twice at the same moment", async () => {
    await twoNetworks("cal");
    const link = await requestLink("cal@example.org", "cal-a");
    const token = link!.searchParams.get("token")!;
    const results = await Promise.all([
      redeemSignInLink(token, from("cal-a")),
      redeemSignInLink(token, from("cal-a")),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await redeemSignInLink(token, from("cal-a"))).toBe(false);
  });

  it("refuses an expired link", async () => {
    await twoNetworks("dee");
    const link = await requestLink("dee@example.org", "dee-a");
    await db.update(authVerifications).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await redeemSignInLink(link!.searchParams.get("token")!, from("dee-a"))).toBe(false);
    expect(state.jar.size).toBe(0);
  });

  it("sends nothing to an unknown address, another network's member, or a disabled one", async () => {
    await createTestNetwork("eve-a");
    const b = await createTestNetwork("eve-b");
    await createTestUser(b.id, "eve@example.org", "member");
    await createTestUser(b.id, "eve-off@example.org", "member", { status: "disabled" });
    expect(await requestLink("nobody@example.org", "eve-a")).toBeNull();
    expect(await requestLink("eve@example.org", "eve-a")).toBeNull();
    expect(await requestLink("eve-off@example.org", "eve-b")).toBeNull();
    expect(
      await db.select().from(authUsers).where(eq(authUsers.email, "nobody@example.org"))
    ).toHaveLength(0);
  });

  it("gives no session where the person has no membership or a disabled one", async () => {
    const { email, b, inB } = await twoNetworks("fay");
    await createTestNetwork("fay-c");
    const link = await requestLink(email, "fay-a");
    expect(await redeemSignInLink(link!.searchParams.get("token")!, from("fay-c"))).toBe(false);

    const again = await requestLink(email, "fay-b");
    await db.update(users).set({ status: "disabled" }).where(eq(users.id, inB.userId));
    expect(await redeemSignInLink(again!.searchParams.get("token")!, from("fay-b"))).toBe(false);
    expect(await db.select().from(sessions).where(eq(sessions.networkId, b.id))).toHaveLength(0);
    const [row] = await db.select().from(users).where(eq(users.id, inB.userId));
    expect(row.status).toBe("disabled");
  });

  it("ends a disabled member's access at once and leaves their other network alone", async () => {
    const { email, b, inB } = await twoNetworks("gus");
    const a1 = await signIn(email, "gus-a");
    const b1 = await signIn(email, "gus-b");
    await db.update(users).set({ status: "disabled" }).where(eq(users.id, inB.userId));
    expect(await whoIs("gus-b", b1.cookie)).toBeNull();

    await revokeAllUserSessions(b.id, inB.userId);
    await db.update(users).set({ status: "active" }).where(eq(users.id, inB.userId));
    expect(await whoIs("gus-b", b1.cookie)).toBeNull();
    expect(await whoIs("gus-a", a1.cookie)).not.toBeNull();
  });

  it("keeps sessions for 30 days without renewing them", async () => {
    const { email, a } = await twoNetworks("hal");
    const { cookie, options } = await signIn(email, "hal-a");
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 2_592_000 });
    expect(options?.domain).toBeUndefined();
    const nearlyOver = new Date(Date.now() + 60_000);
    await db.update(sessions).set({ expiresAt: nearlyOver }).where(eq(sessions.networkId, a.id));
    expect(await whoIs("hal-a", cookie)).not.toBeNull();
    const [row] = await db.select().from(sessions).where(eq(sessions.networkId, a.id));
    expect(row.expiresAt).toEqual(nearlyOver);
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.networkId, a.id));
    expect(await whoIs("hal-a", cookie)).toBeNull();
  });

  it("refuses a cookie with a changed signature, or a token from the database", async () => {
    const { email, a } = await twoNetworks("ida");
    const { cookie } = await signIn(email, "ida-a");
    const [row] = await db.select().from(sessions).where(eq(sessions.networkId, a.id));
    expect(await whoIs("ida-a", `angel-network.session_token=${row.token}`)).toBeNull();
    expect(await whoIs("ida-a", `${cookie!.slice(0, -6)}AAAAAA`)).toBeNull();
  });

  it("keeps the session token out of the error when the database fails", async () => {
    const { email } = await twoNetworks("lou");
    const { cookie } = await signIn(email, "lou-a");
    const spy = vi
      .spyOn(getAuth().api, "getSession")
      .mockRejectedValue(new Error("failed", { cause: "params: secret-token" }));
    try {
      const error = await whoIs("lou-a", cookie).catch((err: unknown) => err);
      expect(error).toBeInstanceOf(Error);
      expect(inspect(error)).not.toContain("secret-token");
    } finally {
      spy.mockRestore();
    }
  });

  it("signs out on the server, not only in the browser", async () => {
    const { email } = await twoNetworks("jan");
    const { cookie } = await signIn(email, "jan-a");
    await whoIs("jan-a", cookie);
    await revokeCurrentSession();
    expect(await whoIs("jan-a", cookie)).toBeNull();
  });

  it("writes the audit log, and keeps no address or browser on the session", async () => {
    const { email, a, inA } = await twoNetworks("kim");
    const { token } = await signIn(email, "kim-a");
    const rows = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.networkId, a.id), eq(auditLogs.actorId, inA.userId)));
    expect(rows.map((r) => r.action).sort()).toEqual([
      "auth.magic_link_requested",
      "auth.signed_in",
    ]);
    expect(rows.every((r) => r.ipAddress === "203.0.113.7")).toBe(true);
    expect(JSON.stringify(rows.map((r) => r.metadata))).not.toContain(token);
    const [session] = await db.select().from(sessions).where(eq(sessions.networkId, a.id));
    expect(session).toMatchObject({ ipAddress: null, userAgent: null });
  });
});
