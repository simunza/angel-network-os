import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const sessionState = vi.hoisted(() => ({
  current: null as {
    sessionId: string;
    actor: {
      id: string;
      networkId: string;
      role: "admin";
      status: "active";
      committeeIds: string[];
      portfolioCompanyIds: string[];
      investedCompanyIds: string[];
    };
    user: { id: string; email: string; name: string; role: "admin" };
    network: { id: string; name: string; slug: string };
  } | null,
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentSession: async () => sessionState.current,
}));

import { db, getSql } from "@/db";
import { authUsers, users } from "@/db/schema";
import * as auditModule from "@/lib/audit";
import { runCsvImportAction } from "@/app/admin/import/actions";
import { createTestNetwork, createTestUser } from "./helpers";

afterAll(() => getSql().end());

const IDLE_STATE = { status: "idle" as const, message: "", errors: [] };

async function setupAdminSession(slugPrefix: string) {
  const slug = `${slugPrefix}-${randomUUID().slice(0, 8)}`;
  const network = await createTestNetwork(slug);
  const adminEmail = `admin-${slug}@example.org`;
  const { userId, actor } = await createTestUser(network.id, adminEmail, "admin");
  const session = {
    sessionId: randomUUID(),
    actor: { ...actor, role: "admin" as const, status: "active" as const },
    user: {
      id: userId,
      email: adminEmail,
      name: `Admin ${slug}`,
      role: "admin" as const,
    },
    network: { id: network.id, name: network.name, slug: network.slug },
  };
  return { network, session };
}

function makeImportForm(kind: "members" | "portfolio", csvText: string) {
  const fd = new FormData();
  fd.set("kind", kind);
  fd.set("csvText", csvText);
  return fd;
}

describe("CSV user import and auth_users identities", () => {
  it("importing the same address into two networks creates one auth_users row and two users rows", async () => {
    const netA = await setupAdminSession("imp-two-a");
    const netB = await setupAdminSession("imp-two-b");
    const sharedEmail = `shared-${randomUUID().slice(0, 8)}@example.org`;
    const csv = `name,email,role\nAma Mensah,${sharedEmail},member`;

    sessionState.current = netA.session;
    const resA = await runCsvImportAction(IDLE_STATE, makeImportForm("members", csv));
    expect(resA.status).toBe("success");

    sessionState.current = netB.session;
    const resB = await runCsvImportAction(IDLE_STATE, makeImportForm("members", csv));
    expect(resB.status).toBe("success");

    const identities = await db
      .select()
      .from(authUsers)
      .where(eq(authUsers.email, sharedEmail));
    expect(identities).toHaveLength(1);

    const memberships = await db
      .select()
      .from(users)
      .where(eq(users.email, sharedEmail));
    expect(memberships).toHaveLength(2);
    expect(memberships.map((m) => m.networkId).sort()).toEqual(
      [netA.network.id, netB.network.id].sort()
    );
    expect(memberships.every((m) => m.authUserId === identities[0].id)).toBe(true);
  });

  it("importing the same file twice creates nothing new", async () => {
    const net = await setupAdminSession("imp-dup");
    const memberEmail = `dup-${randomUUID().slice(0, 8)}@example.org`;
    const csv = `name,email,role\nRuth Tembo,${memberEmail},member`;

    sessionState.current = net.session;
    const first = await runCsvImportAction(IDLE_STATE, makeImportForm("members", csv));
    expect(first.status).toBe("success");
    expect(first.message).toContain("1 created, 0 updated");

    const second = await runCsvImportAction(IDLE_STATE, makeImportForm("members", csv));
    expect(second.status).toBe("success");
    expect(second.message).toContain("0 created, 1 updated");

    const identities = await db
      .select()
      .from(authUsers)
      .where(eq(authUsers.email, memberEmail));
    expect(identities).toHaveLength(1);

    const memberships = await db
      .select()
      .from(users)
      .where(eq(users.email, memberEmail));
    expect(memberships).toHaveLength(1);
    expect(memberships[0].authUserId).toBe(identities[0].id);
  });

  it("importing a portfolio company's address creates its identity", async () => {
    const net = await setupAdminSession("imp-pc");
    const companyEmail = `founder-${randomUUID().slice(0, 8)}@example.org`;
    const csv = [
      "name,instrument,amount,currency,invested_on,sector,status,investors,company_email",
      `AquaFresh Fisheries,Equity,60000,USD,2025-03-15,Agritech,active,,${companyEmail}`,
    ].join("\n");

    sessionState.current = net.session;
    const res = await runCsvImportAction(IDLE_STATE, makeImportForm("portfolio", csv));
    expect(res.status).toBe("success");

    const identities = await db
      .select()
      .from(authUsers)
      .where(eq(authUsers.email, companyEmail));
    expect(identities).toHaveLength(1);

    const memberships = await db
      .select()
      .from(users)
      .where(eq(users.email, companyEmail));
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      networkId: net.network.id,
      authUserId: identities[0].id,
      role: "portfolio_company",
    });
  });

  it("an import that fails partway leaves no auth_users rows behind", async () => {
    const net = await setupAdminSession("imp-fail");
    const rolledBackEmail = `rollback-${randomUUID().slice(0, 8)}@example.org`;
    const csv = `name,email,role\nChipo Mwale,${rolledBackEmail},member`;

    const spy = vi
      .spyOn(auditModule, "writeAuditLog")
      .mockRejectedValueOnce(new Error("simulated audit failure"));

    sessionState.current = net.session;
    try {
      await expect(
        runCsvImportAction(IDLE_STATE, makeImportForm("members", csv))
      ).rejects.toThrow("simulated audit failure");
    } finally {
      spy.mockRestore();
    }

    const identities = await db
      .select()
      .from(authUsers)
      .where(eq(authUsers.email, rolledBackEmail));
    expect(identities).toHaveLength(0);

    const memberships = await db
      .select()
      .from(users)
      .where(eq(users.email, rolledBackEmail));
    expect(memberships).toHaveLength(0);
  });
});
