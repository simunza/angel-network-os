import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AssignDealForm } from "@/components/deals/assign-deal-form";
import { DealEmailComposer } from "@/components/deals/deal-email-composer";
import { DealNotes } from "@/components/deals/deal-notes";
import { DealReviews } from "@/components/deals/deal-reviews";
import { MoveDealDialog } from "@/components/deals/move-deal-dialog";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentSession } from "@/lib/auth/session";
import { getDeal } from "@/lib/deals/detail";
import {
  prepareDealEmail,
  type DealEmailTemplateKey,
} from "@/lib/deals/email";
import {
  formatDealAsk,
  formatDealDate,
  formatDealDateTime,
  formatFileSize,
} from "@/lib/deals/format";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

async function DealDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const rawSearch = await searchParams;
  const rawEmailParam = Array.isArray(rawSearch.email)
    ? rawSearch.email[0]
    : rawSearch.email;
  const session = await getCurrentSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/deals/${id}`)}`);
  }

  const result = await getDeal(session.actor, id);
  if (!result) {
    notFound();
  }

  const {
    deal,
    documents,
    documentsHeldBack,
    reviews,
    currentStageCommittee,
    stageDecisionSuggestion,
    notes,
    timeline,
    permissions,
    assignees,
    moveFolders,
    rejectionReasons,
    allowedEmailTemplates,
    networkSettings,
  } = result;

  const initialEmailTemplate: DealEmailTemplateKey | null =
    rawEmailParam &&
    (allowedEmailTemplates as readonly string[]).includes(rawEmailParam)
      ? (rawEmailParam as DealEmailTemplateKey)
      : null;

  let initialPreparedEmail: {
    templateKey: DealEmailTemplateKey;
    subject: string;
    body: string;
  } | null = null;
  if (initialEmailTemplate) {
    try {
      const prepared = await prepareDealEmail(session.actor, {
        dealId: deal.id,
        templateKey: initialEmailTemplate,
      });
      initialPreparedEmail = {
        templateKey: prepared.templateKey,
        subject: prepared.subject,
        body: prepared.body,
      };
    } catch {
      initialPreparedEmail = null;
    }
  }
  const canViewPipeline = can(session.actor, "pipeline.view", {
    networkId: session.network.id,
  });

  const moveLabels = {
    trigger: t("deals.actions.moveButton"),
    title: t("deals.actions.moveDialogTitle"),
    toFolder: t("deals.actions.moveToLabel"),
    chooseFolder: t("deals.actions.moveChooseFolder"),
    reasonLabel: t("deals.actions.moveReasonLabel"),
    chooseReason: t("deals.actions.moveChooseReason"),
    membersWarning: t("deals.actions.moveMembersWarning"),
    confirm: t("deals.actions.moveConfirm"),
    moving: t("deals.actions.moveMoving"),
    cancel: t("deals.actions.moveCancel"),
    refresh: t("deals.actions.moveRefresh"),
    connectionError: t("deals.actions.connectionError"),
  };

  const location = [deal.city?.trim(), deal.country.trim()]
    .filter(Boolean)
    .join(", ");

  const hasStaffFields = "founderEmail" in deal;

  return (
    <AppShell
      session={session}
      currentPath="/deals"
      brandColour={networkSettings.brandColour}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        {canViewPipeline ? (
          <div>
            <Link
              href="/deals"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{t("deals.backToDeals")}</span>
            </Link>
          </div>
        ) : null}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {deal.companyName}
              </h1>
              <Badge variant="secondary">{deal.folderName}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {deal.sector} · {deal.stage} · {location}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xl font-semibold tabular-nums sm:text-2xl">
              {formatDealAsk(deal.askAmount, deal.currency)}
            </p>
            {permissions.canMove ? (
              <MoveDealDialog
                dealId={deal.id}
                companyName={deal.companyName}
                currentFolderId={deal.folderId}
                folders={moveFolders}
                rejectionReasons={rejectionReasons}
                clearEmailParamOnMove
                labels={moveLabels}
              />
            ) : null}
          </div>
        </div>

        {/* Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("deals.summaryHeading")}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
              {deal.summary}
            </p>
          </CardContent>
        </Card>

        {/* Key Details */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("deals.detailsHeading")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.colFolder")}
                </dt>
                <dd className="mt-1 font-medium">{deal.folderName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.colAsk")}
                </dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {formatDealAsk(deal.askAmount, deal.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.instrumentLabel")}
                </dt>
                <dd className="mt-1 font-medium">{deal.instrument}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.colSector")}
                </dt>
                <dd className="mt-1 font-medium">{deal.sector}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.colStage")}
                </dt>
                <dd className="mt-1 font-medium">{deal.stage}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.locationLabel")}
                </dt>
                <dd className="mt-1 font-medium">{location}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.colAssignee")}
                </dt>
                <dd className="mt-1 font-medium">
                  {deal.assignedToName ?? t("deals.unassignedOption")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.colReceived")}
                </dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {formatDealDate(deal.createdAt, networkSettings.timeZone)}
                </dd>
              </div>
              {hasStaffFields && deal.rejectionReason ? (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t("deals.rejectionReasonLabel")}
                  </dt>
                  <dd className="mt-1 font-medium text-destructive">
                    {deal.rejectionReason}
                  </dd>
                </div>
              ) : null}
            </dl>
            {permissions.canAssign ? (
              <div className="mt-5 border-t border-border pt-4">
                <AssignDealForm
                  dealId={deal.id}
                  currentAssigneeId={deal.assignedToId}
                  assignees={assignees}
                  labels={{
                    label: t("deals.actions.assignLabel"),
                    unassigned: t("deals.unassignedOption"),
                    save: t("deals.actions.assignSave"),
                    saving: t("deals.actions.assignSaving"),
                    connectionError: t("deals.actions.connectionError"),
                  }}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Founder */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("deals.founderHeading")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("deals.founderNameLabel")}
                </dt>
                <dd className="mt-1 font-medium">{deal.founderName}</dd>
              </div>
              {hasStaffFields ? (
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t("deals.founderEmailLabel")}
                  </dt>
                  <dd className="mt-1 break-all font-medium">
                    {deal.founderEmail}
                  </dd>
                </div>
              ) : null}
              {hasStaffFields && deal.founderPhone ? (
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t("deals.founderPhoneLabel")}
                  </dt>
                  <dd className="mt-1 font-medium">{deal.founderPhone}</dd>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>

        {/* Email founder (staff only) */}
        {hasStaffFields && allowedEmailTemplates.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("deals.email.heading")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <DealEmailComposer
                key={deal.folderId}
                dealId={deal.id}
                recipientEmail={deal.founderEmail}
                allowedTemplates={allowedEmailTemplates}
                initialPrepared={initialPreparedEmail}
                templateLabels={{
                  shortlisted: t("deals.email.templates.shortlisted"),
                  invited_to_pitch: t("deals.email.templates.invited_to_pitch"),
                  more_information: t("deals.email.templates.more_information"),
                  rejected: t("deals.email.templates.rejected"),
                  invested: t("deals.email.templates.invested"),
                }}
                labels={{
                  openButton: t("deals.email.openButton"),
                  closeButton: t("deals.email.closeButton"),
                  toLabel: t("deals.email.toLabel"),
                  repliesNotice: t("deals.email.repliesNotice"),
                  templateLabel: t("deals.email.templateLabel"),
                  chooseTemplate: t("deals.email.chooseTemplate"),
                  loadingTemplate: t("deals.email.loadingTemplate"),
                  subjectLabel: t("deals.email.subjectLabel"),
                  bodyLabel: t("deals.email.bodyLabel"),
                  sendButton: t("deals.email.sendButton"),
                  sendingButton: t("deals.email.sendingButton"),
                  connectionError: t("deals.actions.connectionError"),
                  sendConnectionError: t("deals.email.sendConnectionError"),
                }}
              />
            </CardContent>
          </Card>
        ) : null}

        {/* Decision / Committee reviews (staff + committees with access) */}
        {permissions.canReadReviews ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("reviews.heading")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {stageDecisionSuggestion && permissions.canMove ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <p className="text-sm font-medium text-foreground">
                    {t("reviews.suggestionPrefix", {
                      outcome: t(
                        `reviews.decisions.${stageDecisionSuggestion.outcome}`
                      ),
                    })}
                  </p>
                  <MoveDealDialog
                    dealId={deal.id}
                    companyName={deal.companyName}
                    currentFolderId={deal.folderId}
                    folders={moveFolders}
                    rejectionReasons={rejectionReasons}
                    initialFolderId={stageDecisionSuggestion.folderId ?? undefined}
                    triggerLabel={
                      stageDecisionSuggestion.folderName
                        ? t("reviews.suggestionMoveTo", {
                            folder: stageDecisionSuggestion.folderName,
                          })
                        : undefined
                    }
                    buttonVariant="default"
                    clearEmailParamOnMove
                    labels={moveLabels}
                  />
                </div>
              ) : null}
              <DealReviews
                dealId={deal.id}
                currentFolderId={deal.folderId}
                reviews={reviews}
                currentStageCommittee={currentStageCommittee}
                canManage={permissions.canManageReviews}
                conflictBlocksDocuments={networkSettings.conflictBlocksDocuments}
                labels={{
                  noReviewsYet: t("reviews.noReviewsYet"),
                  votesCast: t("reviews.votesCast"),
                  openVoteButton: t("reviews.openVoteButton"),
                  openingVoteButton: t("reviews.openingVoteButton"),
                  openVoteCommitteeInfo: t("reviews.openVoteCommitteeInfo"),
                  openVoteDocumentsHint: t("reviews.openVoteDocumentsHint"),
                  waitingForHeading: t("reviews.waitingForHeading"),
                  waitingForNone: t("reviews.waitingForNone"),
                  conflictsHeading: t("reviews.conflictsHeading"),
                  noConflicts: t("reviews.noConflicts"),
                  conflictQuestion: t("reviews.conflictQuestion"),
                  conflictNo: t("reviews.conflictNo"),
                  conflictYes: t("reviews.conflictYes"),
                  conflictDetailsLabel: t("reviews.conflictDetailsLabel"),
                  conflictDetailsPlaceholder: t(
                    "reviews.conflictDetailsPlaceholder"
                  ),
                  conflictWarnBase: t("reviews.conflictWarnBase"),
                  conflictWarnDocuments: t("reviews.conflictWarnDocuments"),
                  conflictSaveButton: t("reviews.conflictSaveButton"),
                  conflictSavingButton: t("reviews.conflictSavingButton"),
                  conflictChangeButton: t("reviews.conflictChangeButton"),
                  conflictDeclaredBadge: t("reviews.conflictDeclaredBadge"),
                  conflictClearedBadge: t("reviews.conflictClearedBadge"),
                  scorecardPreviewHeading: t("reviews.scorecardPreviewHeading"),
                  voteSecrecyNotice: t("reviews.voteSecrecyNotice"),
                  voteDecisionLabel: t("reviews.voteDecisionLabel"),
                  voteCommentLabel: t("reviews.voteCommentLabel"),
                  voteCommentPlaceholder: t("reviews.voteCommentPlaceholder"),
                  voteSubmitButton: t("reviews.voteSubmitButton"),
                  voteUpdateButton: t("reviews.voteUpdateButton"),
                  voteSavingButton: t("reviews.voteSavingButton"),
                  voteSavedNotice: t("reviews.voteSavedNotice"),
                  yourVoteHeading: t("reviews.yourVoteHeading"),
                  closeVoteButton: t("reviews.closeVoteButton"),
                  closingVoteButton: t("reviews.closingVoteButton"),
                  closeDialogTitle: t("reviews.closeDialogTitle"),
                  closeDialogBody: t("reviews.closeDialogBody"),
                  closeDialogWaiting: t("reviews.closeDialogWaiting"),
                  closeDialogConfirm: t("reviews.closeDialogConfirm"),
                  cancelVoteButton: t("reviews.cancelVoteButton"),
                  cancellingVoteButton: t("reviews.cancellingVoteButton"),
                  cancelDialogTitle: t("reviews.cancelDialogTitle"),
                  cancelDialogBody: t("reviews.cancelDialogBody"),
                  cancelDialogConfirm: t("reviews.cancelDialogConfirm"),
                  dialogCancel: t("reviews.dialogCancel"),
                  formCancel: t("reviews.formCancel"),
                  recordOutcomeHeading: t("reviews.recordOutcomeHeading"),
                  recordOutcomeLabel: t("reviews.recordOutcomeLabel"),
                  recordOutcomeNoteLabel: t("reviews.recordOutcomeNoteLabel"),
                  recordOutcomeNotePlaceholder: t(
                    "reviews.recordOutcomeNotePlaceholder"
                  ),
                  recordOutcomeSubmit: t("reviews.recordOutcomeSubmit"),
                  recordOutcomeSaving: t("reviews.recordOutcomeSaving"),
                  waitingForOutcome: t("reviews.waitingForOutcome"),
                  averagesHeading: t("reviews.averagesHeading"),
                  averageScore: t("reviews.averageScore"),
                  votesHeading: t("reviews.votesHeading"),
                  noVotesCast: t("reviews.noVotesCast"),
                  didNotVoteHeading: t("reviews.didNotVoteHeading"),
                  chairBadge: t("reviews.chairBadge"),
                  outcomeLabel: t("reviews.outcomeLabel"),
                  pastDecisionsHeading: t("reviews.pastDecisionsHeading"),
                  decisions: {
                    proceed: t("reviews.decisions.proceed"),
                    hold: t("reviews.decisions.hold"),
                    reject: t("reviews.decisions.reject"),
                  },
                  statuses: {
                    open: t("reviews.statuses.open"),
                    closed: t("reviews.statuses.closed"),
                    decided: t("reviews.statuses.decided"),
                    cancelled: t("reviews.statuses.cancelled"),
                  },
                  connectionError: t("deals.actions.connectionError"),
                }}
              />
            </CardContent>
          </Card>
        ) : null}

        {/* Documents */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("deals.documentsHeading")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {documentsHeldBack === "unanswered" ? (
              <p
                role="status"
                className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
              >
                {reviews.some((r) => r.status === "open" && r.canDeclare) ? (
                  <>
                    {t("reviews.documentsHeldBack.unansweredCanDeclare")}{" "}
                    <a
                      href="#conflict-question"
                      className="font-medium underline underline-offset-4"
                    >
                      {t("reviews.documentsHeldBack.unansweredLink")}
                    </a>
                  </>
                ) : (
                  t("reviews.documentsHeldBack.unansweredCannotDeclare")
                )}
              </p>
            ) : documentsHeldBack === "conflict" ? (
              <p
                role="status"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground"
              >
                {t("reviews.documentsHeldBack.conflict")}
              </p>
            ) : null}

            {documents.length === 0 ? (
              documentsHeldBack ? null : (
                <p className="text-sm text-muted-foreground">
                  {t("deals.noDocuments")}
                </p>
              )
            ) : (
              <ul className="divide-y divide-border">
                {documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText
                        className="size-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {doc.fileName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t(`deals.documentKind.${doc.kind}`)} ·{" "}
                          {formatFileSize(doc.sizeBytes)}
                        </p>
                      </div>
                    </div>

                    <Link
                      href={`/deals/${deal.id}/documents/${doc.id}`}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "default" }),
                        "min-h-9 px-3"
                      )}
                    >
                      {t("deals.openDocument")}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Private notes (staff + reviewing committees) */}
        {permissions.canReadNotes ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("deals.actions.notesHeading")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <DealNotes
                dealId={deal.id}
                canAddNote={permissions.canAddNote}
                notes={notes.map((n) => ({
                  id: n.id,
                  body: n.body,
                  authorName: n.authorName,
                  folderName: n.folderName,
                  dateLabel: formatDealDateTime(n.createdAt, networkSettings.timeZone),
                }))}
                labels={{
                  visibility: t("deals.actions.notesVisibility"),
                  placeholder: t("deals.actions.notePlaceholder"),
                  submit: t("deals.actions.noteSubmit"),
                  submitting: t("deals.actions.noteSubmitting"),
                  empty: t("deals.actions.notesEmpty"),
                  connectionError: t("deals.actions.connectionError"),
                }}
              />
            </CardContent>
          </Card>
        ) : null}

        {/* Timeline (staff only) */}
        {permissions.canReadTimeline ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("deals.actions.timelineHeading")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {timeline.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("deals.actions.timelineEmpty")}
                </p>
              ) : (
                <ol className="divide-y divide-border">
                  {timeline.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium text-foreground">
                          {entry.kind === "submitted"
                            ? t("deals.actions.timelineSubmitted")
                            : entry.kind === "moved"
                              ? entry.rejectionReason
                                ? t("deals.actions.timelineMovedReason", {
                                    from: entry.fromFolderName ?? "—",
                                    to: entry.toFolderName ?? "—",
                                    reason: entry.rejectionReason,
                                  })
                                : t("deals.actions.timelineMoved", {
                                    from: entry.fromFolderName ?? "—",
                                    to: entry.toFolderName ?? "—",
                                  })
                              : entry.kind === "assigned"
                                ? entry.newAssigneeName
                                  ? t("deals.actions.timelineAssigned", {
                                      name: entry.newAssigneeName,
                                    })
                                  : t("deals.actions.timelineUnassigned")
                                : entry.kind === "review_opened"
                                  ? t("deals.actions.timelineReviewOpened")
                                  : entry.kind === "review_closed"
                                    ? t("deals.actions.timelineReviewClosed")
                                    : entry.kind === "review_decided"
                                      ? t("deals.actions.timelineReviewDecided", {
                                          outcome: entry.outcome
                                            ? t(`reviews.decisions.${entry.outcome}`)
                                            : "—",
                                        })
                                      : entry.kind === "review_cancelled"
                                        ? t(
                                            "deals.actions.timelineReviewCancelled"
                                          )
                                        : entry.subject}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{entry.actorLabel}</span>
                          {entry.kind === "email" ? (
                            <Badge
                              variant={
                                entry.status === "failed"
                                  ? "destructive"
                                  : "outline"
                              }
                            >
                              {t(`deals.actions.timelineEmailStatus.${entry.status}`)}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <time className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatDealDateTime(entry.occurredAt, networkSettings.timeZone)}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function DealDetailPage(props: PageProps<"/deals/[id]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-24">
          <p className="text-sm text-muted-foreground">
            {t("deals.detailLoading")}
          </p>
        </main>
      }
    >
      <DealDetailContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}
