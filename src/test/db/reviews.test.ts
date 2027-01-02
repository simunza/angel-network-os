import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, getSql } from "@/db";
import {
  auditLogs,
  committeeReviews,
  conflictDeclarations,
  folders,
  users,
  votes,
} from "@/db/schema";
import { loadDealAccess } from "@/lib/deals/access";
import { addNote, moveDeal } from "@/lib/deals/actions";
import { can, type Actor } from "@/lib/permissions";
import {
  cancelReview,
  castVote,
  closeReview,
  decideReview,
  declareConflict,
  openReview,
  recordStaffDecision,
} from "@/lib/reviews/actions";
import { listDealReviews } from "@/lib/reviews/detail";
import {
  createTestCommittee,
  createTestDeal,
  createTestFolder,
  createTestUser,
  createTestWorld,
} from "./helpers";

afterAll(() => getSql().end());

const CRITERIA = [
  { key: "team", label: "Team", description: "" },
  { key: "market", label: "Market", description: "" },
];
const SCORES = { team: 4, market: 3 };

async function setUp(slug: string) {
  const world = await createTestWorld(slug);
  const networkId = world.network.id;
  await db
    .update(folders)
    .set({ scorecardCriteria: CRITERIA })
    .where(eq(folders.networkId, networkId));
  const member = (name: string, committeeIds: string[] = []) =>
    createTestUser(networkId, `${name}-${slug}@example.org`, "member", {
      committeeIds,
    }).then((u) => u.actor);
  const investment = await createTestCommittee(networkId, "Investment");
  const [admin, analyst, ann, ben, other, angel] = await Promise.all([
    createTestUser(networkId, `admin-${slug}@example.org`, "admin").then((u) => u.actor),
    createTestUser(networkId, `analyst-${slug}@example.org`, "analyst").then((u) => u.actor),
    member("ann", [world.pipeline.id]),
    member("ben", [world.pipeline.id]),
    member("other", [investment.id]),
    member("angel"),
  ]);
  const deal = await createTestDeal(networkId, world.committeeFolder.id, "Acme");
  const open = () =>
    openReview(analyst, { dealId: deal.id, folderId: world.committeeFolder.id });
  const view = async (actor: Actor) => {
    const access = await loadDealAccess(networkId, deal.id, actor.id);
    return listDealReviews(actor, deal.id, access!.resource);
  };
  return { world, networkId, investment, admin, analyst, ann, ben, other, angel, deal, open, view };
}

const code = (c: string) => expect.objectContaining({ code: c });
const vote = (reviewId: string, decision = "proceed") => ({
  reviewId,
  decision,
  scores: SCORES,
  comment: "Secret comment",
});

describe("committee reviews", () => {
  it("lets staff open one vote per deal, and only on a committee's stage", async () => {
    const s = await setUp("rv-open");
    const input = { dealId: s.deal.id, folderId: s.world.committeeFolder.id };
    await expect(openReview(s.ann, input)).rejects.toThrow();
    await expect(openReview(s.admin, { ...input, folderId: s.world.inbox.id })).rejects.toEqual(code("stage_changed"));
    const results = await Promise.allSettled([s.open(), s.open()]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const plain = await createTestDeal(s.networkId, s.world.workingFolder.id, "Plain");
    await expect(
      openReview(s.admin, { dealId: plain.id, folderId: s.world.workingFolder.id })
    ).rejects.toEqual(code("staff_stage"));
  });

  it("refuses another network's reviews and deals", async () => {
    const a = await setUp("rv-net-a");
    const b = await setUp("rv-net-b");
    const { reviewId } = await a.open();
    await expect(openReview(b.admin, { dealId: a.deal.id, folderId: a.world.committeeFolder.id })).rejects.toEqual(code("not_found"));
    await expect(closeReview(b.admin, { reviewId })).rejects.toEqual(code("not_found"));
    await expect(decideReview(b.admin, { reviewId, outcome: "proceed", note: "x" })).rejects.toEqual(code("not_found"));
    await expect(cancelReview(b.admin, { reviewId })).rejects.toEqual(code("not_found"));
    const forged = { ...b.ann, committeeIds: [a.world.pipeline.id] };
    await expect(declareConflict(forged, { reviewId, hasConflict: false })).rejects.toEqual(code("not_found"));
    await expect(castVote(forged, vote(reviewId))).rejects.toEqual(code("not_found"));
  });

  it("needs a seat on this committee, and an answer to the conflict question", async () => {
    const s = await setUp("rv-seat");
    const { reviewId } = await s.open();
    // Reviewed this deal before, so can read it, but doesn't sit on this committee.
    await db.insert(committeeReviews).values({
      networkId: s.networkId,
      dealId: s.deal.id,
      folderId: s.world.workingFolder.id,
      committeeId: s.investment.id,
      scorecardCriteria: [],
      status: "decided",
      outcome: "proceed",
    });
    for (const actor of [s.other, s.angel, s.admin, s.analyst]) {
      await expect(declareConflict(actor, { reviewId, hasConflict: false })).rejects.toThrow();
      await expect(castVote(actor, vote(reviewId))).rejects.toThrow();
    }
    const [mine] = (await s.view(s.other)).filter((r) => r.id === reviewId);
    expect(mine).toMatchObject({ canVote: false, canDeclare: false });
    await expect(castVote(s.ann, vote(reviewId))).rejects.toEqual(code("conflict_unanswered"));
    await declareConflict(s.ann, { reviewId, hasConflict: false });
    await castVote(s.ann, vote(reviewId));
    await castVote(s.ann, vote(reviewId, "hold"));
    const rows = await db.select().from(votes).where(eq(votes.reviewId, reviewId));
    expect(rows).toHaveLength(1);
    expect(rows[0].decision).toBe("hold");
  });

  it("removes the vote and the notes of a member who declares a conflict", async () => {
    const s = await setUp("rv-conflict");
    const { reviewId } = await s.open();
    await declareConflict(s.ann, { reviewId, hasConflict: false });
    await castVote(s.ann, vote(reviewId));
    await expect(declareConflict(s.ann, { reviewId, hasConflict: true, details: " " })).rejects.toEqual(code("details_required"));
    await declareConflict(s.ann, { reviewId, hasConflict: true, details: "Adviser" });
    expect(await db.select().from(votes).where(eq(votes.reviewId, reviewId))).toHaveLength(0);
    await expect(castVote(s.ann, vote(reviewId))).rejects.toEqual(code("conflicted"));
    await expect(addNote(s.ann, { dealId: s.deal.id, body: "Hello" })).rejects.toThrow();
    const access = await loadDealAccess(s.networkId, s.deal.id, s.ann.id);
    expect(can(s.ann, "deal.note", access!.resource)).toBe(false);
    expect(can(s.ann, "deal.view", access!.resource)).toBe(true);
    await declareConflict(s.ben, { reviewId, hasConflict: false });
    await castVote(s.ben, vote(reviewId));
    await closeReview(s.admin, { reviewId });
    expect((await s.view(s.ann))[0].record).toBeNull();
    expect((await s.view(s.ben))[0].record).not.toBeNull();
  });

  it("checks every score against the criteria the vote opened with", async () => {
    const s = await setUp("rv-scores");
    const { reviewId } = await s.open();
    await db.update(folders).set({ scorecardCriteria: [] }).where(eq(folders.networkId, s.networkId));
    await declareConflict(s.ann, { reviewId, hasConflict: false });
    for (const scores of [{}, { team: 4 }, { team: 4, market: 6 }, { team: 4, market: 2.5 }, { team: 4, market: 0 }, { ...SCORES, extra: 1 }]) {
      await expect(castVote(s.ann, { ...vote(reviewId), scores: scores as Record<string, number> })).rejects.toEqual(code("invalid_scores"));
    }
    await castVote(s.ann, vote(reviewId));
  });

  it("hides open votes from everyone, including the audit log", async () => {
    const s = await setUp("rv-secret");
    const { reviewId } = await s.open();
    await declareConflict(s.ann, { reviewId, hasConflict: false });
    await castVote(s.ann, vote(reviewId, "reject"));
    for (const actor of [s.admin, s.analyst, s.ben]) {
      const json = JSON.stringify(await s.view(actor));
      expect(json).not.toContain("Secret comment");
      expect(json).not.toContain('"reject"');
      expect(JSON.parse(json)[0]).toMatchObject({ voteCount: 1, seatCount: 2, record: null });
    }
    expect((await s.view(s.admin))[0].waitingFor).toHaveLength(1);
    expect((await s.view(s.ben))[0].waitingFor).toBeNull();
    expect((await s.view(s.ann))[0].own.vote?.decision).toBe("reject");
    expect(await s.view(s.angel)).toEqual([]);
    const logs = await db.select().from(auditLogs).where(and(eq(auditLogs.networkId, s.networkId), eq(auditLogs.action, "vote.cast")));
    expect(logs).toHaveLength(1);
    expect(logs[0].metadata).toEqual({ dealId: s.deal.id });
  });

  it("closes with a record that later changes don't touch", async () => {
    const s = await setUp("rv-close");
    const { reviewId } = await s.open();
    await declareConflict(s.ann, { reviewId, hasConflict: false });
    await castVote(s.ann, vote(reviewId));
    await expect(closeReview(s.ann, { reviewId })).rejects.toThrow();
    await expect(decideReview(s.admin, { reviewId, outcome: "proceed" })).rejects.toEqual(code("still_open"));
    await closeReview(s.analyst, { reviewId });
    await expect(closeReview(s.admin, { reviewId })).rejects.toEqual(code("closed"));
    await expect(cancelReview(s.admin, { reviewId })).rejects.toEqual(code("closed"));
    // The votes are visible before anyone has to choose the outcome.
    expect((await s.view(s.admin))[0]).toMatchObject({
      status: "closed",
      canManage: true,
      record: { decision: null },
    });
    await expect(decideReview(s.ann, { reviewId, outcome: "proceed" })).rejects.toThrow();
    await expect(decideReview(s.admin, { reviewId, outcome: "reject" })).rejects.toEqual(code("note_required"));
    await decideReview(s.admin, { reviewId, outcome: "proceed" });
    await expect(decideReview(s.admin, { reviewId, outcome: "proceed" })).rejects.toEqual(code("already_decided"));
    await expect(castVote(s.ann, vote(reviewId, "reject"))).rejects.toEqual(code("closed"));
    await expect(declareConflict(s.ann, { reviewId, hasConflict: true, details: "x" })).rejects.toEqual(code("closed"));
    await db.update(users).set({ name: "Renamed" }).where(eq(users.networkId, s.networkId));
    const [review] = await s.view(s.ben);
    expect(review.record).toMatchObject({
      companyName: "Acme",
      stageName: "Pipeline Committee Vote",
      committeeName: "Pipeline Committee",
      decision: { outcome: "proceed", note: null },
    });
    expect(review.record!.people.map((p) => [p.hasConflict, p.vote?.decision ?? null])).toEqual([
      [false, "proceed"],
      [null, null],
    ]);
    expect(JSON.stringify(review.record)).not.toContain("Renamed");
  });

  it("blocks a move while a vote is open, even at the same moment", async () => {
    const s = await setUp("rv-move");
    const move = () =>
      moveDeal(s.admin, { dealId: s.deal.id, fromFolderId: s.world.committeeFolder.id, toFolderId: s.world.workingFolder.id });
    const { reviewId } = await s.open();
    await expect(move()).rejects.toEqual(code("review_open"));
    await closeReview(s.admin, { reviewId });
    await expect(move()).rejects.toEqual(code("review_open"));
    await expect(s.open()).rejects.toEqual(code("already_open"));
    await decideReview(s.admin, { reviewId, outcome: "hold", note: "No votes" });
    const results = await Promise.allSettled([move(), s.open()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("gives no lasting access from a cancelled vote", async () => {
    const s = await setUp("rv-cancel");
    const { reviewId } = await s.open();
    await cancelReview(s.admin, { reviewId });
    await moveDeal(s.admin, { dealId: s.deal.id, fromFolderId: s.world.committeeFolder.id, toFolderId: s.world.workingFolder.id });
    const access = await loadDealAccess(s.networkId, s.deal.id, s.ann.id);
    expect(can(s.ann, "deal.view", access!.resource)).toBe(false);
  });
});

describe("staff decisions", () => {
  it("records a scored decision in a network with no committees", async () => {
    const s = await setUp("rv-staff");
    const deal = await createTestDeal(s.networkId, s.world.workingFolder.id, "Solo");
    const input = { dealId: deal.id, folderId: s.world.workingFolder.id, scores: SCORES, outcome: "proceed", note: "Good", hasConflict: false };
    await expect(recordStaffDecision(s.ann, input)).rejects.toThrow();
    await expect(recordStaffDecision(s.analyst, { ...input, scores: {} })).rejects.toEqual(code("invalid_scores"));
    await expect(recordStaffDecision(s.analyst, { ...input, hasConflict: true })).rejects.toEqual(code("details_required"));
    const { reviewId } = await recordStaffDecision(s.analyst, input);
    const [row] = await db.select().from(committeeReviews).where(eq(committeeReviews.id, reviewId));
    expect(row).toMatchObject({ committeeId: null, status: "decided", outcome: "proceed" });
    expect(row.decisionRecord).toMatchObject({ committeeName: null, decision: { outcome: "proceed" }, people: [{ hasConflict: false, vote: { scores: SCORES } }] });
    expect(await db.select().from(conflictDeclarations).where(eq(conflictDeclarations.reviewId, reviewId))).toHaveLength(1);
  });

  it("refuses a stage that belongs to a committee, or isn't a working stage", async () => {
    const s = await setUp("rv-staff-no");
    const input = { scores: SCORES, outcome: "proceed", hasConflict: false };
    await expect(recordStaffDecision(s.admin, { ...input, dealId: s.deal.id, folderId: s.world.committeeFolder.id })).rejects.toEqual(code("committee_stage"));
    const fresh = await createTestDeal(s.networkId, s.world.inbox.id, "Fresh");
    await expect(recordStaffDecision(s.admin, { ...input, dealId: fresh.id, folderId: s.world.inbox.id })).rejects.toEqual(code("invalid_input"));
  });

  it("keeps a committee on working stages only", async () => {
    const s = await setUp("rv-check");
    await expect(createTestFolder(s.networkId, "Bad", "on_hold", { committeeId: s.world.pipeline.id })).rejects.toThrow();
  });
});
