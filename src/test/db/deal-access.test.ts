import { afterAll, describe, expect, it } from "vitest";
import { db, getSql } from "@/db";
import { committeeReviews } from "@/db/schema";
import { loadDealAccess } from "@/lib/deals/access";
import { can } from "@/lib/permissions";
import {
  createTestCommittee,
  createTestDeal,
  createTestFolder,
  createTestUser,
  createTestWorld,
} from "./helpers";

const NOBODY = "00000000-0000-4000-8000-000000000000";

describe("loadDealAccess", () => {
  afterAll(async () => {
    await getSql().end();
  });

  it("returns null when the deal belongs to another network", async () => {
    const worldA = await createTestWorld("accessneta");
    const worldB = await createTestWorld("accessnetb");
    const deal = await createTestDeal(
      worldB.network.id,
      worldB.inbox.id,
      "CrossNet"
    );

    await expect(loadDealAccess(worldA.network.id, deal.id, NOBODY)).resolves.toBeNull();
  });

  it("lets an admin and an analyst view every deal in their own network", async () => {
    const world = await createTestWorld("accessstaff");
    const deal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "StaffDeal"
    );
    const admin = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const analyst = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );

    const access = await loadDealAccess(world.network.id, deal.id, NOBODY);

    expect(access).not.toBeNull();
    expect(can(admin.actor, "deal.view", access!.resource)).toBe(true);
    expect(can(analyst.actor, "deal.view", access!.resource)).toBe(true);
  });

  it("lets a committee member view deals in their committee's folder and deals their committee reviewed", async () => {
    const world = await createTestWorld("accesscommittee");
    const member = await createTestUser(
      world.network.id,
      "member@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );

    const inCommittee = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "InCommittee"
    );
    const movedOn = await createTestDeal(
      world.network.id,
      world.workingFolder.id,
      "MovedOn"
    );
    await db.insert(committeeReviews).values({
      networkId: world.network.id,
      dealId: movedOn.id,
      committeeId: world.pipeline.id,
      status: "decided",
      outcome: "proceed",
      folderId: world.committeeFolder.id,
      scorecardCriteria: [],
    });

    const inCommitteeAccess = await loadDealAccess(
      world.network.id,
      inCommittee.id,
      NOBODY
    );
    expect(inCommitteeAccess).not.toBeNull();
    expect(can(member.actor, "deal.view", inCommitteeAccess!.resource)).toBe(
      true
    );

    const movedAccess = await loadDealAccess(world.network.id, movedOn.id, NOBODY);
    expect(movedAccess).not.toBeNull();
    expect(movedAccess!.resource.reviewedCommitteeIds).toContain(
      world.pipeline.id
    );
    expect(can(member.actor, "deal.view", movedAccess!.resource)).toBe(true);
  });

  it("lets a member with no committee view deals only in folders visible to members", async () => {
    const world = await createTestWorld("accessmember");
    const member = await createTestUser(
      world.network.id,
      "member@example.org",
      "member"
    );

    const visibleDeal = await createTestDeal(
      world.network.id,
      world.visibleFolder.id,
      "VisibleDeal"
    );
    const hiddenDeal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "HiddenDeal"
    );

    const visibleAccess = await loadDealAccess(
      world.network.id,
      visibleDeal.id,
      NOBODY
    );
    expect(can(member.actor, "deal.view", visibleAccess!.resource)).toBe(true);

    const hiddenAccess = await loadDealAccess(world.network.id, hiddenDeal.id, NOBODY);
    expect(can(member.actor, "deal.view", hiddenAccess!.resource)).toBe(false);
  });

  it("gives a portfolio company user no deal access", async () => {
    const world = await createTestWorld("accessportfolio");
    const portfolio = await createTestUser(
      world.network.id,
      "portfolio@example.org",
      "portfolio_company"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "PortfolioDeal"
    );

    const access = await loadDealAccess(world.network.id, deal.id, NOBODY);

    expect(access).not.toBeNull();
    expect(can(portfolio.actor, "deal.view", access!.resource)).toBe(false);
  });

  it("gives a disabled user no deal access", async () => {
    const world = await createTestWorld("accessdisabled");
    const disabled = await createTestUser(
      world.network.id,
      "disabled@example.org",
      "analyst",
      { status: "disabled" }
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "DisabledDeal"
    );

    const access = await loadDealAccess(world.network.id, deal.id, NOBODY);

    expect(access).not.toBeNull();
    expect(can(disabled.actor, "deal.view", access!.resource)).toBe(false);
  });

  it("refuses a committee member a deal their committee neither holds nor reviewed", async () => {
    const world = await createTestWorld("accessunreviewed");
    const member = await createTestUser(
      world.network.id,
      "member@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );

    // A second committee with its own folder.
    const secondCommittee = await createTestCommittee(
      world.network.id,
      "Second Committee"
    );
    const secondFolder = await createTestFolder(
      world.network.id,
      "Second Committee Vote",
      "working",
      { position: 4, committeeId: secondCommittee.id }
    );

    // The pipeline reviewed one deal that has since moved to Screening, so a
    // pipeline review row exists in this network for another deal.
    const reviewedDeal = await createTestDeal(
      world.network.id,
      world.workingFolder.id,
      "ReviewedElsewhere"
    );
    await db.insert(committeeReviews).values({
      networkId: world.network.id,
      dealId: reviewedDeal.id,
      committeeId: world.pipeline.id,
      status: "decided",
      outcome: "proceed",
      folderId: world.committeeFolder.id,
      scorecardCriteria: [],
    });

    // None of these three deals has any review row of its own.
    const unreviewedDeals = [
      await createTestDeal(
        world.network.id,
        world.inbox.id,
        "UnreviewedInbox"
      ),
      await createTestDeal(
        world.network.id,
        world.workingFolder.id,
        "UnreviewedScreening"
      ),
      await createTestDeal(
        world.network.id,
        secondFolder.id,
        "SecondCommitteeDeal"
      ),
    ];

    for (const deal of unreviewedDeals) {
      const access = await loadDealAccess(world.network.id, deal.id, NOBODY);
      expect(access).not.toBeNull();
      expect(access!.resource.reviewedCommitteeIds).toEqual([]);
      expect(can(member.actor, "deal.view", access!.resource)).toBe(false);
    }
  });
});
