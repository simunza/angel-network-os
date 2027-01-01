import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { deals } from "@/db/schema";
import { getDeal } from "@/lib/deals/detail";
import {
  createTestDeal,
  createTestDocument,
  createTestUser,
  createTestWorld,
} from "./helpers";

describe("getDeal isolation, permissions, document filtering and PII omission", () => {
  it("refuses deals from another network and malformed UUIDs", async () => {
    const worldA = await createTestWorld("detail-iso-a");
    const worldB = await createTestWorld("detail-iso-b");

    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin@example.org",
      "admin"
    );
    const dealB = await createTestDeal(
      worldB.network.id,
      worldB.visibleFolder.id,
      "ForeignDeal"
    );

    expect(await getDeal(adminA, dealB.id)).toBeNull();
    expect(await getDeal(adminA, "not-a-uuid")).toBeNull();
  });

  it("shows staff founder email, phone, rejection reason, and all documents", async () => {
    const world = await createTestWorld("detail-staff");
    const { actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "StaffDeal"
    );
    await db
      .update(deals)
      .set({ rejectionReason: "Outside mandate" })
      .where(eq(deals.id, deal.id));

    await createTestDocument(world.network.id, deal.id, "deck", "deck.pdf");
    await createTestDocument(
      world.network.id,
      deal.id,
      "financials",
      "financials.pdf"
    );

    const result = await getDeal(analyst, deal.id);
    expect(result).not.toBeNull();
    expect(result!.deal.companyName).toBe("StaffDeal");
    expect("founderEmail" in result!.deal).toBe(true);
    expect("founderPhone" in result!.deal).toBe(true);
    expect("rejectionReason" in result!.deal).toBe(true);
    if ("founderEmail" in result!.deal) {
      expect(result!.deal.founderEmail).toBe("staffdeal@example.org");
      expect(result!.deal.founderPhone).toBe("+260977000000");
      expect(result!.deal.rejectionReason).toBe("Outside mandate");
    }
    expect(result!.documents.map((d) => d.kind).sort()).toEqual([
      "deck",
      "financials",
    ]);
  });

  it("omits founder email, phone, and rejection reason keys for committee members while showing all document kinds", async () => {
    const world = await createTestWorld("detail-committee");
    const { actor: committeeMember } = await createTestUser(
      world.network.id,
      "ruth@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );
    const deal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "CommitteeDeal"
    );
    await db
      .update(deals)
      .set({ rejectionReason: "Valuation" })
      .where(eq(deals.id, deal.id));

    await createTestDocument(world.network.id, deal.id, "deck", "deck.pdf");
    await createTestDocument(
      world.network.id,
      deal.id,
      "financials",
      "financials.pdf"
    );
    await createTestDocument(
      world.network.id,
      deal.id,
      "diligence",
      "diligence.pdf"
    );

    const result = await getDeal(committeeMember, deal.id);
    expect(result).not.toBeNull();
    const record = result!.deal as unknown as Record<string, unknown>;
    expect("founderEmail" in record).toBe(false);
    expect("founderPhone" in record).toBe(false);
    expect("rejectionReason" in record).toBe(false);
    expect(result!.documents.map((d) => d.kind).sort()).toEqual([
      "deck",
      "diligence",
      "financials",
    ]);
  });

  it("shows an ordinary member only the deck on a visible deal and refuses non-visible deals", async () => {
    const world = await createTestWorld("detail-member");
    const { actor: member } = await createTestUser(
      world.network.id,
      "faith@example.org",
      "member"
    );
    const { actor: portfolio } = await createTestUser(
      world.network.id,
      "aquafresh@example.org",
      "portfolio_company"
    );

    const visibleDeal = await createTestDeal(
      world.network.id,
      world.visibleFolder.id,
      "VisibleDeal"
    );
    await createTestDocument(
      world.network.id,
      visibleDeal.id,
      "deck",
      "visible-deck.pdf"
    );
    await createTestDocument(
      world.network.id,
      visibleDeal.id,
      "financials",
      "visible-financials.pdf"
    );

    const hiddenDeal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "HiddenDeal"
    );

    const memberVisible = await getDeal(member, visibleDeal.id);
    expect(memberVisible).not.toBeNull();
    expect(memberVisible!.documents.map((d) => d.kind)).toEqual(["deck"]);
    const record = memberVisible!.deal as unknown as Record<string, unknown>;
    expect("founderEmail" in record).toBe(false);
    expect("founderPhone" in record).toBe(false);
    expect("rejectionReason" in record).toBe(false);

    expect(await getDeal(member, hiddenDeal.id)).toBeNull();
    expect(await getDeal(portfolio, visibleDeal.id)).toBeNull();
  });
});
