"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  cancelReviewAction,
  castVoteAction,
  closeReviewAction,
  decideReviewAction,
  declareConflictAction,
  openReviewAction,
} from "@/app/deals/review-actions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { DecisionRecord } from "@/db/schema";
import type { DealReview } from "@/lib/reviews/detail";
import type { Decision } from "@/lib/reviews/outcome";
import { cn } from "@/lib/utils";

export interface DealReviewsLabels {
  noReviewsYet: string;
  votesCast: string;
  openVoteButton: string;
  openingVoteButton: string;
  openVoteCommitteeInfo: string;
  openVoteDocumentsHint: string;
  waitingForHeading: string;
  waitingForNone: string;
  conflictsHeading: string;
  noConflicts: string;
  conflictQuestion: string;
  conflictNo: string;
  conflictYes: string;
  conflictDetailsLabel: string;
  conflictDetailsPlaceholder: string;
  conflictWarnBase: string;
  conflictWarnDocuments: string;
  conflictSaveButton: string;
  conflictSavingButton: string;
  conflictChangeButton: string;
  conflictDeclaredBadge: string;
  conflictClearedBadge: string;
  scorecardPreviewHeading: string;
  voteSecrecyNotice: string;
  voteDecisionLabel: string;
  voteCommentLabel: string;
  voteCommentPlaceholder: string;
  voteSubmitButton: string;
  voteUpdateButton: string;
  voteSavingButton: string;
  voteSavedNotice: string;
  yourVoteHeading: string;
  closeVoteButton: string;
  closingVoteButton: string;
  closeDialogTitle: string;
  closeDialogBody: string;
  closeDialogWaiting: string;
  closeDialogConfirm: string;
  cancelVoteButton: string;
  cancellingVoteButton: string;
  cancelDialogTitle: string;
  cancelDialogBody: string;
  cancelDialogConfirm: string;
  dialogCancel: string;
  formCancel: string;
  recordOutcomeHeading: string;
  recordOutcomeLabel: string;
  recordOutcomeNoteLabel: string;
  recordOutcomeNotePlaceholder: string;
  recordOutcomeSubmit: string;
  recordOutcomeSaving: string;
  waitingForOutcome: string;
  averagesHeading: string;
  averageScore: string;
  votesHeading: string;
  noVotesCast: string;
  didNotVoteHeading: string;
  chairBadge: string;
  outcomeLabel: string;
  pastDecisionsHeading: string;
  decisions: Record<Decision, string>;
  statuses: Record<"open" | "closed" | "decided" | "cancelled", string>;
  connectionError: string;
}

interface DealReviewsProps {
  dealId: string;
  currentFolderId: string;
  reviews: DealReview[];
  currentStageCommittee: {
    id: string;
    name: string;
    memberCount: number;
  } | null;
  canManage: boolean;
  conflictBlocksDocuments: boolean;
  labels: DealReviewsLabels;
}

const DECISIONS: Decision[] = ["proceed", "hold", "reject"];
const SCORES = [1, 2, 3, 4, 5] as const;

function formatTemplate(template: string, params: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`
  );
}

function DecisionRecordView({
  record,
  labels,
}: {
  record: DecisionRecord;
  labels: DealReviewsLabels;
}) {
  const voters = record.people.filter((p) => p.vote !== null);
  const conflicts = record.people.filter((p) => p.hasConflict === true);
  const didNotVote = record.people.filter(
    (p) => p.vote === null && p.hasConflict !== true
  );

  const averages = record.criteria.map((c) => {
    const vals = voters
      .map((v) => v.vote?.scores[c.key])
      .filter((n): n is number => typeof n === "number");
    const avg =
      vals.length > 0
        ? (vals.reduce((sum, n) => sum + n, 0) / vals.length).toFixed(1)
        : null;
    return { criterion: c, avg };
  });

  return (
    <div className="space-y-4 text-sm">
      {record.decision ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {labels.outcomeLabel}:
            </span>
            <Badge
              variant={
                record.decision.outcome === "reject" ? "destructive" : "default"
              }
            >
              {labels.decisions[record.decision.outcome]}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {record.decision.decidedByName}
            </span>
          </div>
          {record.decision.note ? (
            <p className="mt-2 whitespace-pre-line text-sm text-foreground">
              {record.decision.note}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs font-medium text-muted-foreground">
          {labels.waitingForOutcome}
        </p>
      )}

      {averages.length > 0 && voters.length > 0 ? (
        <div className="space-y-1.5">
          <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {labels.averagesHeading}
          </h4>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {averages.map(({ criterion, avg }) => (
              <div
                key={criterion.key}
                className="rounded-md border border-border px-3 py-2"
              >
                <dt className="text-xs text-muted-foreground">
                  {criterion.label}
                </dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {avg
                    ? formatTemplate(labels.averageScore, { average: avg })
                    : "—"}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div className="space-y-2">
        <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {labels.votesHeading}
        </h4>
        {voters.length === 0 ? (
          <p className="text-sm text-muted-foreground">{labels.noVotesCast}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {voters.map((person) => (
              <li key={person.name} className="space-y-1.5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-foreground">
                      {person.name}
                    </span>
                    {person.isChair ? (
                      <Badge variant="outline">{labels.chairBadge}</Badge>
                    ) : null}
                  </div>
                  {person.vote ? (
                    <Badge
                      variant={
                        person.vote.decision === "reject"
                          ? "destructive"
                          : "secondary"
                      }
                    >
                      {labels.decisions[person.vote.decision]}
                    </Badge>
                  ) : null}
                </div>
                {person.vote && record.criteria.length > 0 ? (
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {record.criteria
                      .map((c) => `${c.label}: ${person.vote?.scores[c.key] ?? "—"}/5`)
                      .join(" · ")}
                  </p>
                ) : null}
                {person.vote?.comment ? (
                  <p className="whitespace-pre-line text-sm text-foreground">
                    {person.vote.comment}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {conflicts.length > 0 ? (
        <div className="space-y-1.5">
          <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {labels.conflictsHeading}
          </h4>
          <ul className="space-y-1.5">
            {conflicts.map((person) => (
              <li
                key={person.name}
                className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm"
              >
                <span className="font-medium">{person.name}</span>
                {person.conflictDetails ? (
                  <span className="text-muted-foreground">
                    {" — "}
                    {person.conflictDetails}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {didNotVote.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">{labels.didNotVoteHeading}: </span>
          {didNotVote.map((p) => p.name).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

function ConflictSection({
  dealId,
  review,
  conflictBlocksDocuments,
  labels,
}: {
  dealId: string;
  review: DealReview;
  conflictBlocksDocuments: boolean;
  labels: DealReviewsLabels;
}) {
  const router = useRouter();
  const detailsId = useId();
  const [editing, setEditing] = useState(review.own.hasConflict === null);
  // Nothing is preselected: the answer is a declaration, so people must choose it.
  const [choice, setChoice] = useState<"no" | "yes" | "">("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!choice) return;
    const hasConflict = choice === "yes";
    startTransition(async () => {
      try {
        const res = await declareConflictAction(
          dealId,
          review.id,
          hasConflict,
          hasConflict ? details : null
        );
        if (res.ok) {
          setEditing(false);
          setError(null);
          router.refresh();
        } else {
          setError(res.error ?? labels.connectionError);
        }
      } catch {
        setError(labels.connectionError);
      }
    });
  }

  return (
    <div id="conflict-question" className="scroll-mt-6 space-y-3">
      {!editing && review.own.hasConflict !== null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3">
          <Badge variant={review.own.hasConflict ? "destructive" : "secondary"}>
            {review.own.hasConflict
              ? labels.conflictDeclaredBadge
              : labels.conflictClearedBadge}
          </Badge>
          <button
            type="button"
            onClick={() => {
              setChoice(review.own.hasConflict ? "yes" : "no");
              setError(null);
              setEditing(true);
            }}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "min-h-9 cursor-pointer px-3"
            )}
          >
            {labels.conflictChangeButton}
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-border p-4"
        >
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-foreground">
              {labels.conflictQuestion}
            </legend>
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-input px-3 py-2 text-sm">
                <input
                  type="radio"
                  name={`conflict-${review.id}`}
                  value="no"
                  required
                  checked={choice === "no"}
                  onChange={() => setChoice("no")}
                  className="size-4 accent-[var(--primary)]"
                />
                <span>{labels.conflictNo}</span>
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-input px-3 py-2 text-sm">
                <input
                  type="radio"
                  name={`conflict-${review.id}`}
                  value="yes"
                  required
                  checked={choice === "yes"}
                  onChange={() => setChoice("yes")}
                  className="size-4 accent-[var(--primary)]"
                />
                <span>{labels.conflictYes}</span>
              </label>
            </div>
          </fieldset>

          {choice === "yes" ? (
            <div className="space-y-3">
              <p
                role="status"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-foreground"
              >
                {labels.conflictWarnBase}
                {conflictBlocksDocuments
                  ? ` ${labels.conflictWarnDocuments}`
                  : ""}
              </p>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={detailsId}
                  className="text-xs font-medium text-muted-foreground"
                >
                  {labels.conflictDetailsLabel}
                </label>
                <textarea
                  id={detailsId}
                  name="details"
                  rows={3}
                  maxLength={1000}
                  required
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder={labels.conflictDetailsPlaceholder}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            {review.own.hasConflict !== null ? (
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setError(null);
                }}
                className={cn(
                  buttonVariants({ variant: "ghost", size: "default" }),
                  "min-h-10 cursor-pointer px-3"
                )}
              >
                {labels.formCancel}
              </button>
            ) : null}
            <button
              type="submit"
              disabled={isPending}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 cursor-pointer px-4"
              )}
            >
              {isPending
                ? labels.conflictSavingButton
                : labels.conflictSaveButton}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function VoteForm({
  dealId,
  review,
  labels,
}: {
  dealId: string;
  review: DealReview;
  labels: DealReviewsLabels;
}) {
  const router = useRouter();
  const commentId = useId();
  const [scores, setScores] = useState<Record<string, number>>(
    () => review.own.vote?.scores ?? {}
  );
  const [decision, setDecision] = useState<Decision | "">(
    () => review.own.vote?.decision ?? ""
  );
  const [comment, setComment] = useState(() => review.own.vote?.comment ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await castVoteAction(
          dealId,
          review.id,
          scores,
          decision,
          comment
        );
        if (res.ok) {
          setError(null);
          router.refresh();
        } else {
          setError(res.error ?? labels.connectionError);
        }
      } catch {
        setError(labels.connectionError);
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        {labels.voteSecrecyNotice}
      </p>

      {review.own.vote ? (
        <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {labels.yourVoteHeading}:
            </span>
            <Badge
              variant={
                review.own.vote.decision === "reject"
                  ? "destructive"
                  : "secondary"
              }
            >
              {labels.decisions[review.own.vote.decision]}
            </Badge>
          </div>
          {review.criteria.length > 0 ? (
            <p className="text-xs tabular-nums text-muted-foreground">
              {review.criteria
                .map(
                  (c) => `${c.label}: ${review.own.vote?.scores[c.key] ?? "—"}/5`
                )
                .join(" · ")}
            </p>
          ) : null}
          {review.own.vote.comment ? (
            <p className="whitespace-pre-line text-sm text-foreground">
              {review.own.vote.comment}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {labels.voteSavedNotice}
          </p>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-5">
        {review.criteria.map((criterion) => {
          const descId = `crit-desc-${review.id}-${criterion.key}`;
          return (
            <fieldset key={criterion.key} className="space-y-2">
              <legend className="text-sm font-medium text-foreground">
                {criterion.label}
              </legend>
              {criterion.description ? (
                <p id={descId} className="text-xs text-muted-foreground">
                  {criterion.description}
                </p>
              ) : null}
              <div className="grid grid-cols-5 gap-2">
                {SCORES.map((score) => (
                  <label
                    key={score}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 py-2 text-sm font-medium tabular-nums",
                      scores[criterion.key] === score
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-input bg-background text-foreground"
                    )}
                  >
                    <input
                      type="radio"
                      name={`score-${review.id}-${criterion.key}`}
                      value={score}
                      required
                      aria-describedby={
                        criterion.description ? descId : undefined
                      }
                      checked={scores[criterion.key] === score}
                      onChange={() =>
                        setScores((prev) => ({
                          ...prev,
                          [criterion.key]: score,
                        }))
                      }
                      className="size-4 accent-[var(--primary)]"
                    />
                    <span>{score}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">
            {labels.voteDecisionLabel}
          </legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {DECISIONS.map((opt) => (
              <label
                key={opt}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium",
                  decision === opt
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-input bg-background text-foreground"
                )}
              >
                <input
                  type="radio"
                  name={`decision-${review.id}`}
                  value={opt}
                  required
                  checked={decision === opt}
                  onChange={() => setDecision(opt)}
                  className="size-4 accent-[var(--primary)]"
                />
                <span>{labels.decisions[opt]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={commentId}
            className="text-xs font-medium text-muted-foreground"
          >
            {labels.voteCommentLabel}
          </label>
          <textarea
            id={commentId}
            name="comment"
            rows={3}
            maxLength={5000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={labels.voteCommentPlaceholder}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className={cn(
              buttonVariants({ variant: "default", size: "default" }),
              "min-h-11 cursor-pointer px-4"
            )}
          >
            {isPending
              ? labels.voteSavingButton
              : review.own.vote
                ? labels.voteUpdateButton
                : labels.voteSubmitButton}
          </button>
        </div>
      </form>
    </div>
  );
}

function StaffOpenControls({
  dealId,
  review,
  labels,
}: {
  dealId: string;
  review: DealReview;
  labels: DealReviewsLabels;
}) {
  const router = useRouter();
  const closeDialogRef = useRef<HTMLDialogElement>(null);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);
  const closeTitleId = useId();
  const cancelTitleId = useId();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleClose() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await closeReviewAction(dealId, review.id);
        if (res.ok) {
          closeDialogRef.current?.close();
          router.refresh();
        } else {
          setError(res.error ?? labels.connectionError);
        }
      } catch {
        setError(labels.connectionError);
      }
    });
  }

  function handleCancel() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await cancelReviewAction(dealId, review.id);
        if (res.ok) {
          cancelDialogRef.current?.close();
          router.refresh();
        } else {
          setError(res.error ?? labels.connectionError);
        }
      } catch {
        setError(labels.connectionError);
      }
    });
  }

  const waiting = review.waitingFor ?? [];

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {labels.waitingForHeading}
        </h4>
        <p className="text-sm text-foreground">
          {waiting.length > 0 ? waiting.join(", ") : labels.waitingForNone}
        </p>
      </div>

      <div className="space-y-1.5">
        <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {labels.conflictsHeading}
        </h4>
        {review.conflicts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{labels.noConflicts}</p>
        ) : (
          <ul className="space-y-1.5">
            {review.conflicts.map((c) => (
              <li
                key={c.name}
                className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm"
              >
                <span className="font-medium">{c.name}</span>
                {c.details ? (
                  <span className="text-muted-foreground">
                    {" — "}
                    {c.details}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setError(null);
            closeDialogRef.current?.showModal();
          }}
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
            "min-h-10 cursor-pointer px-4"
          )}
        >
          {labels.closeVoteButton}
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            cancelDialogRef.current?.showModal();
          }}
          className={cn(
            buttonVariants({ variant: "outline", size: "default" }),
            "min-h-10 cursor-pointer px-4"
          )}
        >
          {labels.cancelVoteButton}
        </button>
      </div>

      <dialog
        ref={closeDialogRef}
        aria-labelledby={closeTitleId}
        className="m-auto w-[min(100%-2rem,28rem)] rounded-xl border border-border bg-background p-0 text-foreground shadow-lg [overscroll-behavior:contain] backdrop:bg-black/50 backdrop:overflow-hidden backdrop:[overscroll-behavior:contain]"
      >
        <div className="space-y-4 p-5">
          <h1 id={closeTitleId} className="text-base font-semibold">
            {labels.closeDialogTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {labels.closeDialogBody}
          </p>
          {waiting.length > 0 ? (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              {formatTemplate(labels.closeDialogWaiting, {
                names: waiting.join(", "),
              })}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => closeDialogRef.current?.close()}
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "min-h-10 cursor-pointer px-3"
              )}
            >
              {labels.dialogCancel}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleClose}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 cursor-pointer px-4"
              )}
            >
              {isPending ? labels.closingVoteButton : labels.closeDialogConfirm}
            </button>
          </div>
        </div>
      </dialog>

      <dialog
        ref={cancelDialogRef}
        aria-labelledby={cancelTitleId}
        className="m-auto w-[min(100%-2rem,28rem)] rounded-xl border border-border bg-background p-0 text-foreground shadow-lg [overscroll-behavior:contain] backdrop:bg-black/50 backdrop:overflow-hidden backdrop:[overscroll-behavior:contain]"
      >
        <div className="space-y-4 p-5">
          <h1 id={cancelTitleId} className="text-base font-semibold">
            {labels.cancelDialogTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {labels.cancelDialogBody}
          </p>
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => cancelDialogRef.current?.close()}
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "min-h-10 cursor-pointer px-3"
              )}
            >
              {labels.dialogCancel}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleCancel}
              className={cn(
                buttonVariants({ variant: "destructive", size: "default" }),
                "min-h-10 cursor-pointer px-4"
              )}
            >
              {isPending
                ? labels.cancellingVoteButton
                : labels.cancelDialogConfirm}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

function RecordOutcomeForm({
  dealId,
  review,
  labels,
}: {
  dealId: string;
  review: DealReview;
  labels: DealReviewsLabels;
}) {
  const router = useRouter();
  const noteId = useId();
  const [outcome, setOutcome] = useState<Decision | "">("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await decideReviewAction(dealId, review.id, outcome, note);
        if (res.ok) {
          setError(null);
          router.refresh();
        } else {
          setError(res.error ?? labels.connectionError);
        }
      } catch {
        setError(labels.connectionError);
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-border p-4"
    >
      <h4 className="text-sm font-semibold text-foreground">
        {labels.recordOutcomeHeading}
      </h4>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-muted-foreground">
          {labels.recordOutcomeLabel}
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {DECISIONS.map((opt) => (
            <label
              key={opt}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium",
                outcome === opt
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-input bg-background text-foreground"
              )}
            >
              <input
                type="radio"
                name={`outcome-${review.id}`}
                value={opt}
                required
                checked={outcome === opt}
                onChange={() => setOutcome(opt)}
                className="size-4 accent-[var(--primary)]"
              />
              <span>{labels.decisions[opt]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={noteId}
          className="text-xs font-medium text-muted-foreground"
        >
          {labels.recordOutcomeNoteLabel}
        </label>
        <textarea
          id={noteId}
          name="note"
          rows={3}
          maxLength={5000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={labels.recordOutcomeNotePlaceholder}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
            "min-h-10 cursor-pointer px-4"
          )}
        >
          {isPending ? labels.recordOutcomeSaving : labels.recordOutcomeSubmit}
        </button>
      </div>
    </form>
  );
}

export function DealReviews({
  dealId,
  currentFolderId,
  reviews,
  currentStageCommittee,
  canManage,
  conflictBlocksDocuments,
  labels,
}: DealReviewsProps) {
  const router = useRouter();
  const [openError, setOpenError] = useState<string | null>(null);
  const [isOpening, startOpening] = useTransition();

  const activeReview =
    reviews.find((r) => r.status === "open" || r.status === "closed") ?? null;
  const pastDecisions = reviews.filter((r) => r.status === "decided");

  function handleOpenVote() {
    setOpenError(null);
    startOpening(async () => {
      try {
        const res = await openReviewAction(dealId, currentFolderId);
        if (res.ok) {
          setOpenError(null);
          router.refresh();
        } else {
          setOpenError(res.error ?? labels.connectionError);
        }
      } catch {
        setOpenError(labels.connectionError);
      }
    });
  }

  return (
    <div className="space-y-6">
      {!activeReview && canManage && currentStageCommittee ? (
        <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">
                {formatTemplate(labels.openVoteCommitteeInfo, {
                  committee: currentStageCommittee.name,
                  count: currentStageCommittee.memberCount,
                })}
              </p>
              {conflictBlocksDocuments ? (
                <p className="text-xs text-muted-foreground">
                  {labels.openVoteDocumentsHint}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              disabled={isOpening}
              onClick={handleOpenVote}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 cursor-pointer px-4"
              )}
            >
              {isOpening ? labels.openingVoteButton : labels.openVoteButton}
            </button>
          </div>
          {openError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {openError}
            </p>
          ) : null}
        </div>
      ) : null}

      {activeReview ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">
                {activeReview.stageName}
              </span>
              {activeReview.committeeName ? (
                <span className="text-sm text-muted-foreground">
                  · {activeReview.committeeName}
                </span>
              ) : null}
              <Badge variant="secondary">
                {labels.statuses[activeReview.status]}
              </Badge>
            </div>
            {activeReview.status === "open" ? (
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {formatTemplate(labels.votesCast, {
                  count: activeReview.voteCount,
                  total: activeReview.seatCount,
                })}
              </span>
            ) : null}
          </div>

          {activeReview.status === "open" ? (
            <div className="space-y-5">
              {activeReview.canDeclare ? (
                <ConflictSection
                  key={`${activeReview.id}-${String(activeReview.own.hasConflict)}`}
                  dealId={dealId}
                  review={activeReview}
                  conflictBlocksDocuments={conflictBlocksDocuments}
                  labels={labels}
                />
              ) : null}

              {activeReview.canDeclare &&
              activeReview.own.hasConflict === null &&
              activeReview.criteria.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                  <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {labels.scorecardPreviewHeading}
                  </h4>
                  <dl className="space-y-2 text-sm">
                    {activeReview.criteria.map((c) => (
                      <div key={c.key}>
                        <dt className="font-medium text-foreground">
                          {c.label}
                        </dt>
                        {c.description ? (
                          <dd className="text-xs text-muted-foreground">
                            {c.description}
                          </dd>
                        ) : null}
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}

              {activeReview.canVote ? (
                <VoteForm
                  key={`${activeReview.id}-${activeReview.own.vote ? "voted" : "new"}`}
                  dealId={dealId}
                  review={activeReview}
                  labels={labels}
                />
              ) : null}

              {!activeReview.canManage && activeReview.conflicts.length > 0 ? (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {labels.conflictsHeading}
                  </h4>
                  <ul className="space-y-1.5">
                    {activeReview.conflicts.map((c) => (
                      <li
                        key={c.name}
                        className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm"
                      >
                        <span className="font-medium">{c.name}</span>
                        {c.details ? (
                          <span className="text-muted-foreground">
                            {" — "}
                            {c.details}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {activeReview.canManage ? (
                <StaffOpenControls
                  dealId={dealId}
                  review={activeReview}
                  labels={labels}
                />
              ) : null}
            </div>
          ) : null}

          {activeReview.status === "closed" ? (
            <div className="space-y-5">
              {activeReview.record ? (
                <DecisionRecordView
                  record={activeReview.record}
                  labels={labels}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {labels.waitingForOutcome}
                </p>
              )}
              {activeReview.canManage ? (
                <RecordOutcomeForm
                  dealId={dealId}
                  review={activeReview}
                  labels={labels}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {pastDecisions.length > 0 ? (
        <div className="space-y-4 border-t border-border pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {labels.pastDecisionsHeading}
          </h3>
          <div className="space-y-4">
            {pastDecisions.map((review) => (
              <div
                key={review.id}
                className="space-y-3 rounded-lg border border-border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {review.stageName}
                    </span>
                    {review.committeeName ? (
                      <span className="text-sm text-muted-foreground">
                        · {review.committeeName}
                      </span>
                    ) : null}
                  </div>
                  {review.outcome ? (
                    <Badge
                      variant={
                        review.outcome === "reject" ? "destructive" : "default"
                      }
                    >
                      {labels.decisions[review.outcome]}
                    </Badge>
                  ) : null}
                </div>
                {review.record ? (
                  <DecisionRecordView record={review.record} labels={labels} />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {!activeReview &&
      pastDecisions.length === 0 &&
      !(canManage && currentStageCommittee) ? (
        <p className="text-sm text-muted-foreground">{labels.noReviewsYet}</p>
      ) : null}
    </div>
  );
}
