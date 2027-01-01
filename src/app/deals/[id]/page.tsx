import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentSession } from "@/lib/auth/session";
import { getDeal } from "@/lib/deals/detail";
import {
  formatDealAsk,
  formatDealDate,
  formatFileSize,
} from "@/lib/deals/format";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

async function DealDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getCurrentSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/deals/${id}`)}`);
  }

  const result = await getDeal(session.actor, id);
  if (!result) {
    notFound();
  }

  const { deal, documents, networkSettings } = result;
  const canViewPipeline = can(session.actor, "pipeline.view", {
    networkId: session.network.id,
  });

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

          <p className="text-xl font-semibold tabular-nums sm:text-2xl">
            {formatDealAsk(deal.askAmount, deal.currency)}
          </p>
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

        {/* Documents */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("deals.documentsHeading")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("deals.noDocuments")}
              </p>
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
      <DealDetailContent params={props.params} />
    </Suspense>
  );
}
