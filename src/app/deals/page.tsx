import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { MobileFilterDisclosure } from "@/components/deals/mobile-filter-disclosure";
import { MoveDealDialog } from "@/components/deals/move-deal-dialog";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCurrentSession } from "@/lib/auth/session";
import { formatDealAsk, formatDealDate } from "@/lib/deals/format";
import { listDeals, type DealListSort } from "@/lib/deals/list";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type RawSearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0];
  return undefined;
}

function buildDealsHref(params: {
  folder?: string;
  q?: string;
  sector?: string | null;
  stage?: string | null;
  currency?: string | null;
  assignee?: string | null;
  sort?: DealListSort;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.folder) qs.set("folder", params.folder);
  if (params.q) qs.set("q", params.q);
  if (params.sector) qs.set("sector", params.sector);
  if (params.stage) qs.set("stage", params.stage);
  if (params.currency) qs.set("currency", params.currency);
  if (params.assignee) qs.set("assignee", params.assignee);
  if (params.sort && params.sort !== "newest") qs.set("sort", params.sort);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  const query = qs.toString();
  return query ? `/deals?${query}` : "/deals";
}

const selectClassName =
  "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-sm text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

async function DealsInboxContent({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login?next=/deals");
  }

  if (!can(session.actor, "pipeline.view", { networkId: session.network.id })) {
    notFound();
  }

  const raw = await searchParams;
  const result = await listDeals(session.actor, {
    folder: firstParam(raw.folder),
    q: firstParam(raw.q),
    sector: firstParam(raw.sector),
    stage: firstParam(raw.stage),
    currency: firstParam(raw.currency),
    assignee: firstParam(raw.assignee),
    sort: firstParam(raw.sort),
    page: firstParam(raw.page),
  });

  const {
    deals,
    folders,
    allCount,
    activeFolder,
    filters,
    hasActiveFilters,
    pagination,
    options,
    networkSettings,
  } = result;

  const isAll = activeFolder === "all";
  const activeFolderName = isAll ? t("deals.folderAll") : activeFolder.name;
  const clearFiltersHref = buildDealsHref({
    folder: filters.folder,
    sort: filters.sort,
  });

  const countLabel =
    pagination.totalItems === 1
      ? t("deals.showingCountSingular")
      : t("deals.showingCount", { count: pagination.totalItems });

  const secondaryActiveCount = [
    filters.sector,
    filters.stage,
    filters.currency,
    filters.assignee,
    filters.sort !== "newest" ? filters.sort : null,
  ].filter(Boolean).length;

  const canMoveDeals = can(session.actor, "deal.move", {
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

  return (
    <AppShell
      session={session}
      currentPath="/deals"
      brandColour={networkSettings.brandColour}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {t("deals.title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("deals.subtitle")}
            </p>
          </div>
          <p className="text-sm font-medium text-muted-foreground">{countLabel}</p>
        </div>

        {/* Folder links */}
        <nav aria-label={t("deals.foldersLabel")} className="flex flex-wrap gap-2">
          {folders.map((folder) => {
            const isActive = !isAll && activeFolder.id === folder.id;
            const href = buildDealsHref({
              folder: folder.id,
              q: filters.q,
              sector: filters.sector,
              stage: filters.stage,
              currency: filters.currency,
              assignee: filters.assignee,
              sort: filters.sort,
            });
            return (
              <Link
                key={folder.id}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                  isActive
                    ? "border-primary bg-primary font-semibold text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted"
                )}
              >
                <span>{folder.name}</span>
                <Badge
                  variant={isActive ? "secondary" : "outline"}
                  className={cn(
                    "tabular-nums",
                    isActive && "bg-primary-foreground/15 text-primary-foreground border-transparent"
                  )}
                >
                  {folder.count}
                </Badge>
              </Link>
            );
          })}

          <Link
            href={buildDealsHref({
              folder: "all",
              q: filters.q,
              sector: filters.sector,
              stage: filters.stage,
              currency: filters.currency,
              assignee: filters.assignee,
              sort: filters.sort,
            })}
            aria-current={isAll ? "page" : undefined}
            className={cn(
              "inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
              isAll
                ? "border-primary bg-primary font-semibold text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted"
            )}
          >
            <span>{t("deals.folderAll")}</span>
            <Badge
              variant={isAll ? "secondary" : "outline"}
              className={cn(
                "tabular-nums",
                isAll && "bg-primary-foreground/15 text-primary-foreground border-transparent"
              )}
            >
              {allCount}
            </Badge>
          </Link>
        </nav>

        {/* Filters & Sort form (URL-backed) */}
        <form
          key={`${filters.folder}-${filters.q}-${filters.sector ?? ""}-${filters.stage ?? ""}-${filters.currency ?? ""}-${filters.assignee ?? ""}-${filters.sort}`}
          method="GET"
          action="/deals"
          autoComplete="off"
          className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-2 lg:grid-cols-6"
        >
          <input type="hidden" name="folder" value={filters.folder} />

          <div className="flex flex-col gap-1 md:col-span-2 lg:col-span-2">
            <label htmlFor="deals-search" className="text-xs font-medium text-muted-foreground">
              {t("deals.searchLabel")}
            </label>
            <Input
              id="deals-search"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder={t("deals.searchPlaceholder")}
              className="h-9 bg-background"
            />
          </div>

          <MobileFilterDisclosure
            defaultOpen={secondaryActiveCount > 0}
            label={t("deals.filtersButton")}
            activeCount={secondaryActiveCount}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="deals-sector" className="text-xs font-medium text-muted-foreground">
                {t("deals.sectorLabel")}
              </label>
              <select
                id="deals-sector"
                name="sector"
                defaultValue={filters.sector ?? ""}
                className={selectClassName}
              >
                <option value="">{t("deals.anyOption")}</option>
                {options.sectors.map((sector) => (
                  <option key={sector} value={sector}>
                    {sector}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="deals-stage" className="text-xs font-medium text-muted-foreground">
                {t("deals.stageLabel")}
              </label>
              <select
                id="deals-stage"
                name="stage"
                defaultValue={filters.stage ?? ""}
                className={selectClassName}
              >
                <option value="">{t("deals.anyOption")}</option>
                {options.stages.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="deals-currency" className="text-xs font-medium text-muted-foreground">
                {t("deals.currencyLabel")}
              </label>
              <select
                id="deals-currency"
                name="currency"
                defaultValue={filters.currency ?? ""}
                className={selectClassName}
              >
                <option value="">{t("deals.anyOption")}</option>
                {options.currencies.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="deals-assignee" className="text-xs font-medium text-muted-foreground">
                {t("deals.assigneeLabel")}
              </label>
              <select
                id="deals-assignee"
                name="assignee"
                defaultValue={filters.assignee ?? ""}
                className={selectClassName}
              >
                <option value="">{t("deals.anyOption")}</option>
                <option value="unassigned">{t("deals.unassignedOption")}</option>
                {options.assignees.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 md:col-span-2 lg:col-span-2">
              <label htmlFor="deals-sort" className="text-xs font-medium text-muted-foreground">
                {t("deals.sortLabel")}
              </label>
              <select
                id="deals-sort"
                name="sort"
                defaultValue={filters.sort}
                className={selectClassName}
              >
                <option value="newest">{t("deals.sortNewest")}</option>
                <option value="oldest">{t("deals.sortOldest")}</option>
                <option value="company_asc">{t("deals.sortCompanyAsc")}</option>
              </select>
            </div>
          </MobileFilterDisclosure>

          <div className="flex flex-wrap items-end gap-2 md:col-span-2 lg:col-span-4 lg:justify-end">
            <button
              type="submit"
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "h-9 cursor-pointer px-4"
              )}
            >
              {t("deals.applyFilters")}
            </button>
            {hasActiveFilters ? (
              <Link
                href={clearFiltersHref}
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "h-9 px-3"
                )}
              >
                {t("deals.clearFilters")}
              </Link>
            ) : null}
          </div>
        </form>

        {/* Empty states */}
        {deals.length === 0 ? (
          <Card className="text-center">
            <CardHeader>
              <CardTitle className="text-lg">
                {hasActiveFilters
                  ? t("deals.emptyFilteredTitle")
                  : t("deals.emptyFolderTitle", { folder: activeFolderName })}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-4 pb-6">
              <p className="max-w-md text-sm text-muted-foreground">
                {hasActiveFilters
                  ? t("deals.emptyFilteredBody")
                  : t("deals.emptyFolderBody")}
              </p>
              {hasActiveFilters ? (
                <Link
                  href={clearFiltersHref}
                  className={cn(buttonVariants({ variant: "default", size: "default" }), "h-9 px-4")}
                >
                  {t("deals.clearFilters")}
                </Link>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Mobile stacked cards (< md) — zero horizontal scrolling */}
            <ul className="flex flex-col gap-3 md:hidden" aria-label={t("deals.tableCaption", { folder: activeFolderName })}>
              {deals.map((deal) => (
                <li key={deal.id}>
                  <Card size="sm">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-base">
                          <Link
                            href={`/deals/${deal.id}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {deal.companyName}
                          </Link>
                        </CardTitle>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {formatDealAsk(deal.askAmount, deal.currency)}
                        </span>
                      </div>
                      {isAll ? (
                        <div className="pt-1">
                          <Badge variant="secondary">{deal.folderName}</Badge>
                        </div>
                      ) : null}
                    </CardHeader>
                    <CardContent>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                        <div>
                          <dt className="text-muted-foreground">{t("deals.colSector")}</dt>
                          <dd className="font-medium text-foreground">{deal.sector}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{t("deals.colStage")}</dt>
                          <dd className="font-medium text-foreground">{deal.stage}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{t("deals.colCountry")}</dt>
                          <dd className="font-medium text-foreground">{deal.country.trim()}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{t("deals.colAssignee")}</dt>
                          <dd className="font-medium text-foreground">
                            {deal.assignedToName ?? t("deals.unassignedOption")}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-muted-foreground">{t("deals.colReceived")}</dt>
                          <dd className="font-medium text-foreground">
                            {formatDealDate(deal.createdAt, networkSettings.timeZone)}
                          </dd>
                        </div>
                      </dl>
                      {canMoveDeals ? (
                        <div className="mt-3 flex justify-end border-t border-border pt-3">
                          <MoveDealDialog
                            dealId={deal.id}
                            companyName={deal.companyName}
                            currentFolderId={deal.folderId}
                            folders={folders}
                            rejectionReasons={options.rejectionReasons}
                            buttonSize="sm"
                            labels={moveLabels}
                          />
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>

            {/* Desktop semantic table (>= md) */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="deals-table-caption"
              className="hidden rounded-xl border border-border bg-card md:block"
            >
              <Table>
                <TableCaption id="deals-table-caption" className="visually-hidden">
                  {t("deals.tableCaption", { folder: activeFolderName })}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("deals.colCompany")}</TableHead>
                    {isAll ? <TableHead scope="col">{t("deals.colFolder")}</TableHead> : null}
                    <TableHead scope="col">{t("deals.colSector")}</TableHead>
                    <TableHead scope="col">{t("deals.colStage")}</TableHead>
                    <TableHead scope="col" className="text-right">
                      {t("deals.colAsk")}
                    </TableHead>
                    <TableHead scope="col">{t("deals.colCountry")}</TableHead>
                    <TableHead scope="col">{t("deals.colAssignee")}</TableHead>
                    <TableHead scope="col">{t("deals.colReceived")}</TableHead>
                    {canMoveDeals ? (
                      <TableHead scope="col" className="text-right">
                        {t("deals.actions.colActions")}
                      </TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deals.map((deal) => (
                    <TableRow key={deal.id}>
                      <th
                        scope="row"
                        className="p-2 text-left align-middle font-medium whitespace-nowrap"
                      >
                        <Link
                          href={`/deals/${deal.id}`}
                          className="text-foreground underline-offset-4 hover:underline"
                        >
                          {deal.companyName}
                        </Link>
                      </th>
                      {isAll ? (
                        <TableCell>
                          <Badge variant="secondary">{deal.folderName}</Badge>
                        </TableCell>
                      ) : null}
                      <TableCell>{deal.sector}</TableCell>
                      <TableCell>{deal.stage}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatDealAsk(deal.askAmount, deal.currency)}
                      </TableCell>
                      <TableCell>{deal.country.trim()}</TableCell>
                      <TableCell>
                        {deal.assignedToName ?? (
                          <span className="text-muted-foreground">
                            {t("deals.unassignedOption")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatDealDate(deal.createdAt, networkSettings.timeZone)}
                      </TableCell>
                      {canMoveDeals ? (
                        <TableCell className="text-right">
                          <MoveDealDialog
                            dealId={deal.id}
                            companyName={deal.companyName}
                            currentFolderId={deal.folderId}
                            folders={folders}
                            rejectionReasons={options.rejectionReasons}
                            buttonSize="sm"
                            labels={moveLabels}
                          />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            {pagination.totalPages > 1 ? (
              <nav
                aria-label="Pagination"
                className="flex items-center justify-between gap-4 border-t border-border pt-4"
              >
                <p className="text-sm text-muted-foreground">
                  {t("deals.pageOf", {
                    page: pagination.page,
                    totalPages: pagination.totalPages,
                  })}
                </p>
                <div className="flex items-center gap-2">
                  {pagination.page > 1 ? (
                    <Link
                      href={buildDealsHref({
                        ...filters,
                        page: pagination.page - 1,
                      })}
                      className={cn(buttonVariants({ variant: "outline", size: "default" }), "h-9 px-3")}
                    >
                      {t("deals.previousPage")}
                    </Link>
                  ) : null}
                  {pagination.page < pagination.totalPages ? (
                    <Link
                      href={buildDealsHref({
                        ...filters,
                        page: pagination.page + 1,
                      })}
                      className={cn(buttonVariants({ variant: "outline", size: "default" }), "h-9 px-3")}
                    >
                      {t("deals.nextPage")}
                    </Link>
                  ) : null}
                </div>
              </nav>
            ) : null}
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function DealsPage(props: PageProps<"/deals">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-24">
          <p className="text-sm text-muted-foreground">{t("deals.loading")}</p>
        </main>
      }
    >
      <DealsInboxContent searchParams={props.searchParams} />
    </Suspense>
  );
}
