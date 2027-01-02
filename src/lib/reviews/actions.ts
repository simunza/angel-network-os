import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/db";
import {
  committeeMembers,
  committeeReviews,
  committees,
  conflictDeclarations,
  deals,
  folders,
  users,
  votes,
  type DecisionRecord,
  type ScorecardCriterion,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { loadDealAccess } from "@/lib/deals/access";
import { authorize, type Actor } from "@/lib/permissions";
import { leadingDecision, type Decision } from "./outcome";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type ReviewErrorCode =
  | "not_found"
  | "stage_changed"
  | "staff_stage"
  | "committee_stage"
  | "no_members"
  | "already_open"
  | "closed"
  | "still_open"
  | "already_decided"
  | "conflict_unanswered"
  | "conflicted"
  | "details_required"
  | "invalid_scores"
  | "invalid_input"
  | "note_required";

export class ReviewError extends Error {
  constructor(readonly code: ReviewErrorCode) {
    super(code);
    this.name = "ReviewError";
  }
}

const uuid = z.uuid();
const decisionSchema = z.enum(["proceed", "hold", "reject"]);

function requireId(id: string): string {
  if (!uuid.safeParse(id).success) throw new ReviewError("not_found");
  return id;
}

/** Trims text and returns null when it is empty. */
function cleanText(value: string | null | undefined, max = 5000): string | null {
  const text = (value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .trim();
  if (text.length > max) throw new ReviewError("invalid_input");
  return text || null;
}

function parseDecision(value: string): Decision {
  const parsed = decisionSchema.safeParse(value);
  if (!parsed.success) throw new ReviewError("invalid_input");
  return parsed.data;
}

/** Requires one whole number from 1 to 5 for every criterion, and nothing else. */
function parseScores(
  scores: Record<string, number>,
  criteria: ScorecardCriterion[]
): Record<string, number> {
  const clean: Record<string, number> = {};
  for (const { key } of criteria) {
    const score = Object.hasOwn(scores, key) ? scores[key] : undefined;
    if (!Number.isInteger(score) || score! < 1 || score! > 5) {
      throw new ReviewError("invalid_scores");
    }
    clean[key] = score!;
  }
  if (Object.keys(scores).length !== criteria.length) {
    throw new ReviewError("invalid_scores");
  }
  return clean;
}

/** Locks the deal and its stage, so that neither changes until the commit. */
async function lockDeal(
  tx: Transaction,
  networkId: string,
  dealId: string,
  expectedFolderId: string
) {
  const [deal] = await tx
    .select({
      id: deals.id,
      companyName: deals.companyName,
      folderId: folders.id,
      folderName: folders.name,
      folderType: folders.type,
      committeeId: folders.committeeId,
      criteria: folders.scorecardCriteria,
    })
    .from(deals)
    .innerJoin(
      folders,
      and(eq(folders.id, deals.folderId), eq(folders.networkId, networkId))
    )
    .where(and(eq(deals.id, dealId), eq(deals.networkId, networkId)))
    .for("update", { of: [deals, folders] });
  if (!deal) throw new ReviewError("not_found");
  if (deal.folderId !== expectedFolderId) throw new ReviewError("stage_changed");
  return deal;
}

/** Locks a review. Every change to a vote, a conflict or an outcome does this first. */
async function lockReview(tx: Transaction, networkId: string, reviewId: string) {
  const [review] = await tx
    .select()
    .from(committeeReviews)
    .where(
      and(
        eq(committeeReviews.id, reviewId),
        eq(committeeReviews.networkId, networkId)
      )
    )
    .for("update");
  if (!review) throw new ReviewError("not_found");
  return review;
}

/** Active members with a seat on the committee. */
function seats(
  executor: Pick<Database, "select">,
  networkId: string,
  committeeId: string
) {
  return executor
    .select({
      userId: users.id,
      name: users.name,
      isChair: committeeMembers.isChair,
    })
    .from(committeeMembers)
    .innerJoin(
      users,
      and(eq(users.id, committeeMembers.userId), eq(users.networkId, networkId))
    )
    .where(
      and(
        eq(committeeMembers.networkId, networkId),
        eq(committeeMembers.committeeId, committeeId),
        eq(users.role, "member"),
        eq(users.status, "active")
      )
    )
    .orderBy(asc(users.name));
}

/** Opens a committee vote on a deal in its current stage. */
export async function openReview(
  actor: Actor,
  input: { dealId: string; folderId: string }
): Promise<{ reviewId: string }> {
  const { networkId } = actor;
  authorize(actor, "review.manage", { networkId });
  const dealId = requireId(input.dealId);

  return db.transaction(async (tx) => {
    const deal = await lockDeal(tx, networkId, dealId, input.folderId);
    if (!deal.committeeId) throw new ReviewError("staff_stage");
    const [open] = await tx
      .select({ id: committeeReviews.id })
      .from(committeeReviews)
      .where(
        and(
          eq(committeeReviews.networkId, networkId),
          eq(committeeReviews.dealId, dealId),
          inArray(committeeReviews.status, ["open", "closed"])
        )
      );
    if (open) throw new ReviewError("already_open");
    if ((await seats(tx, networkId, deal.committeeId)).length === 0) {
      throw new ReviewError("no_members");
    }

    const [review] = await tx
      .insert(committeeReviews)
      .values({
        networkId,
        dealId,
        folderId: deal.folderId,
        committeeId: deal.committeeId,
        scorecardCriteria: deal.criteria,
        openedBy: actor.id,
      })
      .returning({ id: committeeReviews.id });
    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "review.opened",
      entityType: "deal",
      entityId: dealId,
      metadata: { reviewId: review.id, folderId: deal.folderId },
    });
    return { reviewId: review.id };
  });
}

/** Records the actor's answer to the conflict question. A conflict removes their vote. */
export async function declareConflict(
  actor: Actor,
  input: { reviewId: string; hasConflict: boolean; details?: string | null }
): Promise<void> {
  const { networkId } = actor;
  const reviewId = requireId(input.reviewId);
  const details = input.hasConflict ? cleanText(input.details, 1000) : null;
  if (input.hasConflict && !details) throw new ReviewError("details_required");

  await db.transaction(async (tx) => {
    const review = await lockReview(tx, networkId, reviewId);
    requireSeat(actor, review);
    if (review.status !== "open") throw new ReviewError("closed");
    authorize(actor, "review.declare_conflict", {
      networkId,
      committeeId: review.committeeId,
      reviewStatus: review.status,
    });

    const now = new Date();
    await tx
      .insert(conflictDeclarations)
      .values({
        networkId,
        reviewId,
        userId: actor.id,
        hasConflict: input.hasConflict,
        details,
        declaredAt: now,
      })
      .onConflictDoUpdate({
        target: [conflictDeclarations.reviewId, conflictDeclarations.userId],
        set: { hasConflict: input.hasConflict, details, declaredAt: now },
      });
    if (input.hasConflict) {
      await tx
        .delete(votes)
        .where(
          and(
            eq(votes.networkId, networkId),
            eq(votes.reviewId, reviewId),
            eq(votes.userId, actor.id)
          )
        );
    }
    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "review.conflict_declared",
      entityType: "review",
      entityId: reviewId,
      metadata: { dealId: review.dealId, hasConflict: input.hasConflict },
    });
  });
}

/** Someone without a seat gets the same answer as for a review that doesn't exist. */
function requireSeat(actor: Actor, review: { committeeId: string | null }): void {
  if (!review.committeeId || !actor.committeeIds.includes(review.committeeId)) {
    throw new ReviewError("not_found");
  }
}

/** Saves the actor's vote. They can change it until the review closes. */
export async function castVote(
  actor: Actor,
  input: {
    reviewId: string;
    scores: Record<string, number>;
    decision: string;
    comment?: string | null;
  }
): Promise<void> {
  const { networkId } = actor;
  const reviewId = requireId(input.reviewId);
  const decision = parseDecision(input.decision);
  const comment = cleanText(input.comment);

  await db.transaction(async (tx) => {
    const review = await lockReview(tx, networkId, reviewId);
    requireSeat(actor, review);
    if (review.status !== "open") throw new ReviewError("closed");
    const [declaration] = await tx
      .select({ hasConflict: conflictDeclarations.hasConflict })
      .from(conflictDeclarations)
      .where(
        and(
          eq(conflictDeclarations.networkId, networkId),
          eq(conflictDeclarations.reviewId, reviewId),
          eq(conflictDeclarations.userId, actor.id)
        )
      );
    if (!declaration) throw new ReviewError("conflict_unanswered");
    if (declaration.hasConflict) throw new ReviewError("conflicted");
    authorize(actor, "review.vote", {
      networkId,
      committeeId: review.committeeId,
      reviewStatus: review.status,
      hasConflict: declaration.hasConflict,
    });

    const scores = parseScores(input.scores, review.scorecardCriteria);
    const castAt = new Date();
    await tx
      .insert(votes)
      .values({ networkId, reviewId, userId: actor.id, scores, decision, comment, castAt })
      .onConflictDoUpdate({
        target: [votes.reviewId, votes.userId],
        set: { scores, decision, comment, castAt },
      });
    // Never the decision or the scores: the audit log is readable while the vote is open.
    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "vote.cast",
      entityType: "review",
      entityId: reviewId,
      metadata: { dealId: review.dealId },
    });
  });
}

/** Everyone with a seat now, plus anyone who answered or voted and has since left. */
async function loadPeople(
  tx: Transaction,
  networkId: string,
  review: { id: string; committeeId: string | null }
): Promise<DecisionRecord["people"]> {
  const current = review.committeeId
    ? await seats(tx, networkId, review.committeeId)
    : [];
  const answers = await tx
    .select({
      userId: users.id,
      name: users.name,
      hasConflict: conflictDeclarations.hasConflict,
      details: conflictDeclarations.details,
      decision: votes.decision,
      scores: votes.scores,
      comment: votes.comment,
    })
    .from(conflictDeclarations)
    .innerJoin(
      users,
      and(
        eq(users.id, conflictDeclarations.userId),
        eq(users.networkId, networkId)
      )
    )
    .leftJoin(
      votes,
      and(
        eq(votes.reviewId, conflictDeclarations.reviewId),
        eq(votes.userId, conflictDeclarations.userId),
        eq(votes.networkId, networkId)
      )
    )
    .where(
      and(
        eq(conflictDeclarations.networkId, networkId),
        eq(conflictDeclarations.reviewId, review.id)
      )
    )
    .orderBy(asc(users.name));

  const answered = new Set(answers.map((a) => a.userId));
  const chairs = new Set(current.filter((s) => s.isChair).map((s) => s.userId));
  return [
    ...answers.map((a) => ({
      name: a.name,
      isChair: chairs.has(a.userId),
      hasConflict: a.hasConflict,
      conflictDetails: a.details,
      vote:
        a.decision && a.scores
          ? { decision: a.decision, scores: a.scores, comment: a.comment }
          : null,
    })),
    ...current
      .filter((s) => !answered.has(s.userId))
      .map((s) => ({
        name: s.name,
        isChair: s.isChair,
        hasConflict: null,
        conflictDetails: null,
        vote: null,
      })),
  ];
}

/** Ends voting. Nobody can change a vote afterwards, and the votes become visible. */
export async function closeReview(
  actor: Actor,
  input: { reviewId: string }
): Promise<void> {
  const { networkId } = actor;
  authorize(actor, "review.manage", { networkId });
  const reviewId = requireId(input.reviewId);

  await db.transaction(async (tx) => {
    const review = await lockReview(tx, networkId, reviewId);
    if (review.status !== "open") throw new ReviewError("closed");
    await freezeRecord(tx, actor, review);
    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "review.closed",
      entityType: "deal",
      entityId: review.dealId,
      metadata: { reviewId, folderId: review.folderId },
    });
  });
}

/** Records the outcome after voting has closed. It doesn't move the deal. */
export async function decideReview(
  actor: Actor,
  input: { reviewId: string; outcome: string; note?: string | null }
): Promise<void> {
  const { networkId } = actor;
  authorize(actor, "review.manage", { networkId });
  const reviewId = requireId(input.reviewId);
  const outcome = parseDecision(input.outcome);
  const note = cleanText(input.note);

  await db.transaction(async (tx) => {
    const review = await lockReview(tx, networkId, reviewId);
    if (review.status === "open") throw new ReviewError("still_open");
    if (review.status !== "closed" || !review.decisionRecord) {
      throw new ReviewError("already_decided");
    }
    const cast = review.decisionRecord.people.flatMap((p) =>
      p.vote ? [p.vote.decision] : []
    );
    if (!note && leadingDecision(cast) !== outcome) {
      throw new ReviewError("note_required");
    }
    await saveDecision(tx, actor, review, review.decisionRecord, outcome, note);
  });
}

type ReviewRow = typeof committeeReviews.$inferSelect;

/** Copies the votes and names into the record, so that later changes don't alter it. */
async function freezeRecord(
  tx: Transaction,
  actor: Actor,
  review: ReviewRow
): Promise<DecisionRecord> {
  const { networkId } = actor;
  const [names] = await tx
    .select({
      companyName: deals.companyName,
      stageName: folders.name,
      committeeName: committees.name,
      closedByName: users.name,
    })
    .from(deals)
    .innerJoin(
      folders,
      and(eq(folders.id, review.folderId), eq(folders.networkId, networkId))
    )
    .innerJoin(users, and(eq(users.id, actor.id), eq(users.networkId, networkId)))
    .leftJoin(
      committees,
      and(
        eq(committees.id, sql`${review.committeeId}::uuid`),
        eq(committees.networkId, networkId)
      )
    )
    .where(and(eq(deals.id, review.dealId), eq(deals.networkId, networkId)));
  if (!names) throw new ReviewError("not_found");

  const closedAt = new Date();
  const record: DecisionRecord = {
    version: 1,
    ...names,
    openedAt: review.openedAt.toISOString(),
    closedAt: closedAt.toISOString(),
    decision: null,
    criteria: review.scorecardCriteria,
    people: await loadPeople(tx, networkId, review),
  };
  await tx
    .update(committeeReviews)
    .set({
      status: "closed",
      closedAt,
      closedBy: actor.id,
      decisionRecord: record,
      updatedAt: closedAt,
    })
    .where(
      and(
        eq(committeeReviews.id, review.id),
        eq(committeeReviews.networkId, networkId)
      )
    );
  return record;
}

async function saveDecision(
  tx: Transaction,
  actor: Actor,
  review: ReviewRow,
  record: DecisionRecord,
  outcome: Decision,
  note: string | null
): Promise<void> {
  const { networkId } = actor;
  const [decider] = await tx
    .select({ name: users.name })
    .from(users)
    .where(and(eq(users.id, actor.id), eq(users.networkId, networkId)));
  const decidedAt = new Date();
  await tx
    .update(committeeReviews)
    .set({
      status: "decided",
      outcome,
      outcomeNote: note,
      decidedAt,
      decidedBy: actor.id,
      updatedAt: decidedAt,
      decisionRecord: {
        ...record,
        decision: {
          outcome,
          note,
          decidedAt: decidedAt.toISOString(),
          decidedByName: decider.name,
        },
      },
    })
    .where(
      and(
        eq(committeeReviews.id, review.id),
        eq(committeeReviews.networkId, networkId)
      )
    );
  await writeAuditLog(tx, {
    networkId,
    actorId: actor.id,
    action: "review.decided",
    entityType: "deal",
    entityId: review.dealId,
    metadata: { reviewId: review.id, folderId: review.folderId, outcome },
  });
}

/** Ends a vote that was opened by mistake, before it closes. The votes stay hidden. */
export async function cancelReview(
  actor: Actor,
  input: { reviewId: string }
): Promise<void> {
  const { networkId } = actor;
  authorize(actor, "review.manage", { networkId });
  const reviewId = requireId(input.reviewId);

  await db.transaction(async (tx) => {
    const review = await lockReview(tx, networkId, reviewId);
    if (review.status !== "open") throw new ReviewError("closed");
    const now = new Date();
    await tx
      .update(committeeReviews)
      .set({
        status: "cancelled",
        closedAt: now,
        closedBy: actor.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(committeeReviews.id, reviewId),
          eq(committeeReviews.networkId, networkId)
        )
      );
    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "review.cancelled",
      entityType: "deal",
      entityId: review.dealId,
      metadata: { reviewId, folderId: review.folderId },
    });
  });
}

/** Records one staff member's decision on a stage that no committee owns. */
export async function recordStaffDecision(
  actor: Actor,
  input: {
    dealId: string;
    folderId: string;
    scores: Record<string, number>;
    outcome: string;
    note?: string | null;
    hasConflict: boolean;
    conflictDetails?: string | null;
  }
): Promise<{ reviewId: string }> {
  const { networkId } = actor;
  const dealId = requireId(input.dealId);
  const access = await loadDealAccess(networkId, dealId, actor.id);
  if (!access) throw new ReviewError("not_found");
  if (access.resource.folderCommitteeId) {
    authorize(actor, "review.manage", { networkId });
    throw new ReviewError("committee_stage");
  }
  authorize(actor, "review.decide_as_staff", access.resource);
  const outcome = parseDecision(input.outcome);
  const note = cleanText(input.note);
  const conflictDetails = input.hasConflict
    ? cleanText(input.conflictDetails, 1000)
    : null;
  if (input.hasConflict && !conflictDetails) {
    throw new ReviewError("details_required");
  }

  return db.transaction(async (tx) => {
    const deal = await lockDeal(tx, networkId, dealId, input.folderId);
    // The stage may have been given to a committee since the check above.
    if (deal.committeeId) throw new ReviewError("committee_stage");
    if (deal.folderType !== "working") throw new ReviewError("invalid_input");
    const scores = parseScores(input.scores, deal.criteria);
    const [review] = await tx
      .insert(committeeReviews)
      .values({
        networkId,
        dealId,
        folderId: deal.folderId,
        committeeId: null,
        scorecardCriteria: deal.criteria,
        openedBy: actor.id,
      })
      .returning();
    await tx.insert(conflictDeclarations).values({
      networkId,
      reviewId: review.id,
      userId: actor.id,
      hasConflict: input.hasConflict,
      details: conflictDetails,
    });
    await tx.insert(votes).values({
      networkId,
      reviewId: review.id,
      userId: actor.id,
      scores,
      decision: outcome,
      comment: note,
    });
    const record = await freezeRecord(tx, actor, review);
    await saveDecision(tx, actor, review, record, outcome, note);
    return { reviewId: review.id };
  });
}
