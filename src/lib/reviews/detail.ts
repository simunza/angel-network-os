import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  committeeMembers,
  committeeReviews,
  committees,
  conflictDeclarations,
  folders,
  users,
  votes,
  type DecisionRecord,
  type ScorecardCriterion,
} from "@/db/schema";
import {
  can,
  type Actor,
  type PermissionResource,
  type ReviewStatus,
} from "@/lib/permissions";
import type { Decision } from "./outcome";

export interface DealReview {
  id: string;
  folderId: string;
  stageName: string;
  /** Null when staff decided. */
  committeeName: string | null;
  /** "closed" means that staff still have to record the outcome. */
  status: ReviewStatus;
  outcome: Decision | null;
  openedAt: Date;
  closedAt: Date | null;
  criteria: ScorecardCriterion[];
  seatCount: number;
  voteCount: number;
  conflicts: Array<{ name: string; details: string | null }>;
  /** Staff only, while the vote is open. */
  waitingFor: string[] | null;
  /** The viewer's own answers. */
  own: {
    hasConflict: boolean | null;
    vote: {
      decision: Decision;
      scores: Record<string, number>;
      comment: string | null;
    } | null;
  };
  canDeclare: boolean;
  canVote: boolean;
  canManage: boolean;
  /** Who voted for what. Null unless the viewer may read it. */
  record: DecisionRecord | null;
}

/**
 * The reviews of one deal, newest first. Call it with the resource from
 * loadDealAccess, after checking deal.view. Nothing about other people's
 * open votes leaves this function.
 */
export async function listDealReviews(
  actor: Actor,
  dealId: string,
  access: PermissionResource
): Promise<DealReview[]> {
  const { networkId } = actor;
  if (!can(actor, "review.conflicts_read", access)) return [];

  const rows = await db
    .select({
      review: committeeReviews,
      stageName: folders.name,
      committeeName: committees.name,
    })
    .from(committeeReviews)
    .innerJoin(
      folders,
      and(
        eq(folders.id, committeeReviews.folderId),
        eq(folders.networkId, networkId)
      )
    )
    .leftJoin(
      committees,
      and(
        eq(committees.id, committeeReviews.committeeId),
        eq(committees.networkId, networkId)
      )
    )
    .where(
      and(
        eq(committeeReviews.networkId, networkId),
        eq(committeeReviews.dealId, dealId),
        ne(committeeReviews.status, "cancelled")
      )
    )
    .orderBy(desc(committeeReviews.openedAt), desc(committeeReviews.id));

  return Promise.all(
    rows.map(async ({ review, stageName, committeeName }) => {
      const ofReview = (table: typeof votes | typeof conflictDeclarations) =>
        and(eq(table.networkId, networkId), eq(table.reviewId, review.id));
      const [declarations, voters, seats, [ownVote]] = await Promise.all([
        db
          .select({
            userId: users.id,
            name: users.name,
            hasConflict: conflictDeclarations.hasConflict,
            details: conflictDeclarations.details,
          })
          .from(conflictDeclarations)
          .innerJoin(
            users,
            and(
              eq(users.id, conflictDeclarations.userId),
              eq(users.networkId, networkId)
            )
          )
          .where(ofReview(conflictDeclarations)),
        // Only who voted. What they voted stays in the database until the close.
        db.select({ userId: votes.userId }).from(votes).where(ofReview(votes)),
        review.committeeId
          ? db
              .select({ userId: users.id, name: users.name })
              .from(committeeMembers)
              .innerJoin(
                users,
                and(
                  eq(users.id, committeeMembers.userId),
                  eq(users.networkId, networkId)
                )
              )
              .where(
                and(
                  eq(committeeMembers.networkId, networkId),
                  eq(committeeMembers.committeeId, review.committeeId),
                  eq(users.role, "member"),
                  eq(users.status, "active")
                )
              )
              .orderBy(users.name)
          : [],
        db
          .select({
            decision: votes.decision,
            scores: votes.scores,
            comment: votes.comment,
          })
          .from(votes)
          .where(and(ofReview(votes), eq(votes.userId, actor.id))),
      ]);

      const own = declarations.find((d) => d.userId === actor.id);
      const resource: PermissionResource = {
        ...access,
        committeeId: review.committeeId,
        reviewStatus: review.status,
        hasConflict: own?.hasConflict,
      };
      const isOpen = review.status === "open";
      const done = new Set([
        ...voters.map((v) => v.userId),
        ...declarations.filter((d) => d.hasConflict).map((d) => d.userId),
      ]);
      return {
        id: review.id,
        folderId: review.folderId,
        stageName,
        committeeName,
        status: review.status,
        outcome: review.outcome,
        openedAt: review.openedAt,
        closedAt: review.closedAt,
        criteria: review.scorecardCriteria,
        seatCount: seats.length,
        voteCount: voters.length,
        conflicts: declarations
          .filter((d) => d.hasConflict)
          .map(({ name, details }) => ({ name, details })),
        waitingFor:
          isOpen && can(actor, "review.waiting_read", resource)
            ? seats.filter((s) => !done.has(s.userId)).map((s) => s.name)
            : null,
        own: { hasConflict: own?.hasConflict ?? null, vote: ownVote ?? null },
        canDeclare: can(actor, "review.declare_conflict", resource),
        canVote: can(actor, "review.vote", resource),
        canManage: review.status !== "decided" && can(actor, "review.manage", resource),
        record: can(actor, "review.votes_read", resource)
          ? review.decisionRecord
          : null,
      };
    })
  );
}
