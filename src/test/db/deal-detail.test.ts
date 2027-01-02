import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { deals } from "@/db/schema";
import { moveDeal } from "@/lib/deals/actions";
import { getDeal } from "@/lib/deals/detail";
import {
  cancelReview,
  castVote,
  closeReview,
  decideReview,
  declareConflict,
  openReview,
} from "@/lib/reviews/actions";
import {
  createTestDeal,
  createTestDocument,
  createTestReview,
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

    await createTestReview(deal, world.pipeline.id, [committeeMember]);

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

  it("hides open vote decisions, scores, and comments from admin in getDeal, and gives plain members an empty reviews list", async () => {
    const world = await createTestWorld("detail-open-vote");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const { actor: voter } = await createTestUser(
      world.network.id,
      "voter@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );
    const { actor: plainMember } = await createTestUser(
      world.network.id,
      "plain@example.org",
      "member"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.visibleFolder.id,
      "SecretVoteDeal"
    );

    const { reviewId } = await openReview(admin, {
      dealId: deal.id,
      folderId: world.visibleFolder.id,
    });
    await declareConflict(voter, { reviewId, hasConflict: false });
    await castVote(voter, {
      reviewId,
      scores: {},
      decision: "proceed",
      comment: "TOP_SECRET_VOTE_COMMENT_999",
    });

    const adminView = await getDeal(admin, deal.id);
    expect(adminView).not.toBeNull();
    expect(adminView!.reviews).toHaveLength(1);
    expect(adminView!.reviews[0].voteCount).toBe(1);
    expect(adminView!.reviews[0].record).toBeNull();
    const serialized = JSON.stringify(adminView);
    expect(serialized).not.toContain("TOP_SECRET_VOTE_COMMENT_999");

    const plainView = await getDeal(plainMember, deal.id);
    expect(plainView).not.toBeNull();
    expect(plainView!.reviews).toEqual([]);
    expect(plainView!.permissions.canReadReviews).toBe(false);
  });

  it("shows the four review timeline events only to staff, and clears the stage suggestion after moving", async () => {
    const world = await createTestWorld("detail-review-timeline");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const { actor: voter } = await createTestUser(
      world.network.id,
      "voter@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );
    const deal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "TimelineReviewDeal"
    );

    // 1. Open and cancel a review
    const first = await openReview(admin, {
      dealId: deal.id,
      folderId: world.committeeFolder.id,
    });
    await cancelReview(admin, { reviewId: first.reviewId });

    // 2. Open, vote, close, and decide Proceed
    const second = await openReview(admin, {
      dealId: deal.id,
      folderId: world.committeeFolder.id,
    });
    await declareConflict(voter, { reviewId: second.reviewId, hasConflict: false });
    await castVote(voter, {
      reviewId: second.reviewId,
      scores: {},
      decision: "proceed",
      comment: "Looks strong",
    });
    await closeReview(admin, { reviewId: second.reviewId });
    await decideReview(admin, {
      reviewId: second.reviewId,
      outcome: "proceed",
      note: null,
    });

    const staffView = await getDeal(admin, deal.id);
    expect(staffView).not.toBeNull();
    const kinds = staffView!.timeline.map((e) => e.kind);
    expect(kinds).toContain("review_opened");
    expect(kinds).toContain("review_cancelled");
    expect(kinds).toContain("review_closed");
    expect(kinds).toContain("review_decided");
    const decidedEntry = staffView!.timeline.find(
      (e) => e.kind === "review_decided"
    );
    expect(decidedEntry && "outcome" in decidedEntry ? decidedEntry.outcome : null).toBe(
      "proceed"
    );

    // Suggestion points to the next working folder (Screening, position 2)
    expect(staffView!.stageDecisionSuggestion).toEqual({
      outcome: "proceed",
      folderId: world.workingFolder.id,
      folderName: world.workingFolder.name,
    });

    // Committee member gets no timeline entries
    const memberView = await getDeal(voter, deal.id);
    expect(memberView).not.toBeNull();
    expect(memberView!.timeline).toEqual([]);

    // Moving the deal clears the suggestion
    await moveDeal(admin, {
      dealId: deal.id,
      fromFolderId: world.committeeFolder.id,
      toFolderId: world.workingFolder.id,
    });
    const afterMove = await getDeal(admin, deal.id);
    expect(afterMove).not.toBeNull();
    expect(afterMove!.stageDecisionSuggestion).toBeNull();

    // Coming back to the stage doesn't bring the old decision's suggestion back
    await moveDeal(admin, {
      dealId: deal.id,
      fromFolderId: world.workingFolder.id,
      toFolderId: world.committeeFolder.id,
    });
    const afterReturn = await getDeal(admin, deal.id);
    expect(afterReturn!.stageDecisionSuggestion).toBeNull();
  });
});
