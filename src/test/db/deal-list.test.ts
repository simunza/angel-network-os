import { describe, expect, it } from "vitest";
import { listDeals } from "@/lib/deals/list";
import { ForbiddenError } from "@/lib/permissions";
import { createTestDeal, createTestUser, createTestWorld } from "./helpers";

describe("listDeals isolation, permissions, filters and sorting", () => {
  it("returns only the actor's own network in rows and folder counts", async () => {
    const worldA = await createTestWorld("list-iso-a");
    const worldB = await createTestWorld("list-iso-b");

    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin@example.org",
      "admin"
    );

    await createTestDeal(worldA.network.id, worldA.inbox.id, "AlphaCo");
    await createTestDeal(worldA.network.id, worldA.workingFolder.id, "BetaCo");
    await createTestDeal(worldB.network.id, worldB.inbox.id, "ForeignCo");
    await createTestDeal(worldB.network.id, worldB.workingFolder.id, "ForeignCo2");

    // Default folder is Inbox (by type)
    const inboxResult = await listDeals(adminA);
    expect(inboxResult.activeFolder).not.toBe("all");
    if (inboxResult.activeFolder !== "all") {
      expect(inboxResult.activeFolder.type).toBe("inbox");
    }
    expect(inboxResult.deals.map((d) => d.companyName)).toEqual(["AlphaCo"]);
    expect(inboxResult.allCount).toBe(2);
    expect(inboxResult.folders.find((f) => f.id === worldA.inbox.id)?.count).toBe(1);
    expect(
      inboxResult.folders.find((f) => f.id === worldA.workingFolder.id)?.count
    ).toBe(1);

    // Passing another network's folder ID falls back to own network's Inbox
    const foreignFolderResult = await listDeals(adminA, {
      folder: worldB.inbox.id,
    });
    expect(foreignFolderResult.deals.map((d) => d.companyName)).toEqual(["AlphaCo"]);

    // "all" still includes only network A, including pagination.totalItems
    const allResult = await listDeals(adminA, { folder: "all" });
    expect(allResult.deals.map((d) => d.companyName).sort()).toEqual([
      "AlphaCo",
      "BetaCo",
    ]);
    expect(allResult.pagination.totalItems).toBe(2);
  });

  it("scopes options.assignees to the actor's network and ignores foreign assignee IDs", async () => {
    const worldA = await createTestWorld("list-assignee-iso-a");
    const worldB = await createTestWorld("list-assignee-iso-b");

    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin-a@example.org",
      "admin"
    );
    const { userId: analystAId } = await createTestUser(
      worldA.network.id,
      "analyst-a@example.org",
      "analyst"
    );
    const { userId: analystBId } = await createTestUser(
      worldB.network.id,
      "analyst-b@example.org",
      "analyst"
    );

    await createTestDeal(worldA.network.id, worldA.inbox.id, "NetworkACo", {
      assignedTo: analystAId,
    });
    await createTestDeal(worldB.network.id, worldB.inbox.id, "NetworkBCo", {
      assignedTo: analystBId,
    });

    const result = await listDeals(adminA, {
      folder: "all",
      assignee: analystBId,
    });

    const assigneeIds = result.options.assignees.map((u) => u.id);
    expect(assigneeIds).toContain(analystAId);
    expect(assigneeIds).not.toContain(analystBId);
    expect(result.filters.assignee).toBeNull();
    expect(result.deals.map((d) => d.companyName)).toEqual(["NetworkACo"]);
  });

  it("refuses committee members, ordinary members, portfolio users, and disabled staff", async () => {
    const world = await createTestWorld("list-rbac");
    await createTestDeal(world.network.id, world.inbox.id, "InboxCo");

    const { actor: committeeMember } = await createTestUser(
      world.network.id,
      "committee@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );
    const { actor: member } = await createTestUser(
      world.network.id,
      "member@example.org",
      "member"
    );
    const { actor: portfolio } = await createTestUser(
      world.network.id,
      "portfolio@example.org",
      "portfolio_company"
    );
    const { actor: disabledAdmin } = await createTestUser(
      world.network.id,
      "disabled@example.org",
      "admin",
      { status: "disabled" }
    );

    await expect(listDeals(committeeMember)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listDeals(member)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listDeals(portfolio)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listDeals(disabledAdmin)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("filters by sector, stage, currency, assignee, and unassigned while keeping folder counts unfiltered", async () => {
    const world = await createTestWorld("list-filters");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const { userId: analystId, actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );

    await createTestDeal(world.network.id, world.inbox.id, "SolarOne", {
      sector: "Energy",
      stage: "Seed",
      currency: "USD",
      assignedTo: analystId,
    });
    await createTestDeal(world.network.id, world.workingFolder.id, "AgriTwo", {
      sector: "Agritech",
      stage: "Pre-seed",
      currency: "ZMW",
      assignedTo: null,
    });
    await createTestDeal(world.network.id, world.workingFolder.id, "SolarThree", {
      sector: "Energy",
      stage: "Series A",
      currency: "KES",
      assignedTo: null,
    });

    // Sector filter across "all"; folder counts stay unfiltered
    const bySector = await listDeals(analyst, {
      folder: "all",
      sector: "Energy",
    });
    expect(bySector.deals.map((d) => d.companyName).sort()).toEqual([
      "SolarOne",
      "SolarThree",
    ]);
    expect(bySector.allCount).toBe(3);
    expect(bySector.folders.find((f) => f.id === world.workingFolder.id)?.count).toBe(2);

    // Stage filter
    const byStage = await listDeals(admin, {
      folder: "all",
      stage: "Pre-seed",
    });
    expect(byStage.deals.map((d) => d.companyName)).toEqual(["AgriTwo"]);

    // Currency filter
    const byCurrency = await listDeals(admin, {
      folder: "all",
      currency: "KES",
    });
    expect(byCurrency.deals.map((d) => d.companyName)).toEqual(["SolarThree"]);

    // Assigned user filter
    const byAssignee = await listDeals(admin, {
      folder: "all",
      assignee: analystId,
    });
    expect(byAssignee.deals.map((d) => d.companyName)).toEqual(["SolarOne"]);

    // Unassigned filter
    const unassigned = await listDeals(admin, {
      folder: "all",
      assignee: "unassigned",
    });
    expect(unassigned.deals.map((d) => d.companyName).sort()).toEqual([
      "AgriTwo",
      "SolarThree",
    ]);

    // Invalid filter values are ignored safely without error
    const invalid = await listDeals(admin, {
      folder: "nonsense",
      sort: "nonsense",
      sector: "NotASector",
      stage: "NotAStage",
      currency: "XXX",
      assignee: "not-a-uuid",
      page: "abc",
    });
    expect(invalid.activeFolder).not.toBe("all");
    if (invalid.activeFolder !== "all") {
      expect(invalid.activeFolder.type).toBe("inbox");
    }
    expect(invalid.filters.sort).toBe("newest");
    expect(invalid.filters.page).toBe(1);
    expect(invalid.hasActiveFilters).toBe(false);
  });

  it("sorts newest, oldest, and company A to Z", async () => {
    const world = await createTestWorld("list-sort");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );

    await createTestDeal(world.network.id, world.inbox.id, "Zebra Pay", {
      createdAt: new Date("2026-01-01T10:00:00Z"),
    });
    await createTestDeal(world.network.id, world.inbox.id, "alpha Solar", {
      createdAt: new Date("2026-01-02T10:00:00Z"),
    });
    await createTestDeal(world.network.id, world.inbox.id, "Midway Health", {
      createdAt: new Date("2026-01-03T10:00:00Z"),
    });

    const newest = await listDeals(admin, { sort: "newest" });
    expect(newest.deals.map((d) => d.companyName)).toEqual([
      "Midway Health",
      "alpha Solar",
      "Zebra Pay",
    ]);

    const oldest = await listDeals(admin, { sort: "oldest" });
    expect(oldest.deals.map((d) => d.companyName)).toEqual([
      "Zebra Pay",
      "alpha Solar",
      "Midway Health",
    ]);

    const alpha = await listDeals(admin, { sort: "company_asc" });
    expect(alpha.deals.map((d) => d.companyName)).toEqual([
      "alpha Solar",
      "Midway Health",
      "Zebra Pay",
    ]);
  });

  it("treats % and _ in company search as literal characters", async () => {
    const world = await createTestWorld("list-like-escape");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );

    await createTestDeal(world.network.id, world.inbox.id, "100% Solar");
    await createTestDeal(world.network.id, world.inbox.id, "Plain Solar");
    await createTestDeal(world.network.id, world.inbox.id, "Agri_Tech");
    await createTestDeal(world.network.id, world.inbox.id, "AgriXTech");

    const percentMatch = await listDeals(admin, { q: "%" });
    expect(percentMatch.deals.map((d) => d.companyName)).toEqual(["100% Solar"]);

    const underscoreMatch = await listDeals(admin, { q: "Agri_Tech" });
    expect(underscoreMatch.deals.map((d) => d.companyName)).toEqual(["Agri_Tech"]);
  });

  it("strips null characters from search text and treats '\\u0000' as no search", async () => {
    const world = await createTestWorld("list-null-char");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );

    await createTestDeal(world.network.id, world.inbox.id, "NullSafeCo");

    const result = await listDeals(admin, { q: "\u0000" });
    expect(result.filters.q).toBe("");
    expect(result.hasActiveFilters).toBe(false);
    expect(result.deals.map((d) => d.companyName)).toEqual(["NullSafeCo"]);
  });

  it("never includes founder email or phone keys in returned rows", async () => {
    const world = await createTestWorld("list-no-pii");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );

    await createTestDeal(world.network.id, world.inbox.id, "PrivateCo");

    const result = await listDeals(admin);
    expect(result.deals).toHaveLength(1);
    const row = result.deals[0] as unknown as Record<string, unknown>;
    expect("founderEmail" in row).toBe(false);
    expect("founderPhone" in row).toBe(false);
    expect("founder_email" in row).toBe(false);
    expect("founder_phone" in row).toBe(false);
  });
});
