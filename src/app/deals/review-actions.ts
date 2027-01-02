"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { ForbiddenError } from "@/lib/permissions";
import {
  ReviewError,
  cancelReview,
  castVote,
  closeReview,
  decideReview,
  declareConflict,
  openReview,
  type ReviewErrorCode,
} from "@/lib/reviews/actions";

export interface ReviewActionResult {
  ok: boolean;
  code?: ReviewErrorCode;
  error?: string;
}

function mapReviewError(code: ReviewErrorCode): string {
  switch (code) {
    case "not_found":
      return t("reviews.errors.notFound");
    case "stage_changed":
      return t("reviews.errors.stageChanged");
    case "staff_stage":
      return t("reviews.errors.staffStage");
    case "committee_stage":
      return t("reviews.errors.committeeStage");
    case "no_members":
      return t("reviews.errors.noMembers");
    case "already_open":
      return t("reviews.errors.alreadyOpen");
    case "closed":
      return t("reviews.errors.closed");
    case "still_open":
      return t("reviews.errors.stillOpen");
    case "already_decided":
      return t("reviews.errors.alreadyDecided");
    case "conflict_unanswered":
      return t("reviews.errors.conflictUnanswered");
    case "conflicted":
      return t("reviews.errors.conflicted");
    case "details_required":
      return t("reviews.errors.detailsRequired");
    case "invalid_scores":
      return t("reviews.errors.invalidScores");
    case "invalid_input":
      return t("reviews.errors.invalidInput");
    case "note_required":
      return t("reviews.errors.noteRequired");
  }
}

function handleReviewFailure(err: unknown, label: string): ReviewActionResult {
  if (err instanceof ForbiddenError) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }
  if (err instanceof ReviewError) {
    return { ok: false, code: err.code, error: mapReviewError(err.code) };
  }
  console.error(
    `[reviews/${label}] failed:`,
    err instanceof Error ? err.name : "UnknownError"
  );
  return { ok: false, error: t("deals.actions.unexpectedError") };
}

export async function openReviewAction(
  dealId: string,
  folderId: string
): Promise<ReviewActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    await openReview(session.actor, { dealId, folderId });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleReviewFailure(err, "open");
  }
}

export async function declareConflictAction(
  dealId: string,
  reviewId: string,
  hasConflict: boolean,
  details: string | null
): Promise<ReviewActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    await declareConflict(session.actor, { reviewId, hasConflict, details });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleReviewFailure(err, "conflict");
  }
}

export async function castVoteAction(
  dealId: string,
  reviewId: string,
  scores: Record<string, number>,
  decision: string,
  comment: string | null
): Promise<ReviewActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    await castVote(session.actor, { reviewId, scores, decision, comment });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleReviewFailure(err, "vote");
  }
}

export async function closeReviewAction(
  dealId: string,
  reviewId: string
): Promise<ReviewActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    await closeReview(session.actor, { reviewId });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleReviewFailure(err, "close");
  }
}

export async function decideReviewAction(
  dealId: string,
  reviewId: string,
  outcome: string,
  note: string | null
): Promise<ReviewActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    await decideReview(session.actor, { reviewId, outcome, note });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleReviewFailure(err, "decide");
  }
}

export async function cancelReviewAction(
  dealId: string,
  reviewId: string
): Promise<ReviewActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    await cancelReview(session.actor, { reviewId });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleReviewFailure(err, "cancel");
  }
}
