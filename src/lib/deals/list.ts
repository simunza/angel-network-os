import { and, asc, count, desc, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { deals, folders, networkSettings, users } from "@/db/schema";
import { authorize, type Actor } from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";

export const DEALS_PAGE_SIZE = 50;

export type DealListSort = "newest" | "oldest" | "company_asc";

export interface DealListFiltersInput {
  folder?: string;
  q?: string;
  sector?: string;
  stage?: string;
  currency?: string;
  assignee?: string;
  sort?: string;
  page?: number | string;
}

export interface DealListFolder {
  id: string;
  name: string;
  type: "inbox" | "working" | "committee" | "invested" | "rejected" | "on_hold";
  position: number;
  visibleToMembers: boolean;
  count: number;
}

export interface DealListItem {
  id: string;
  companyName: string;
  folderId: string;
  folderName: string;
  folderType: DealListFolder["type"];
  sector: string;
  stage: string;
  askAmount: string;
  currency: string;
  country: string;
  assignedToId: string | null;
  assignedToName: string | null;
  createdAt: Date;
}

export interface NormalizedDealListFilters {
  folder: string; // folder UUID or "all"
  q: string;
  sector: string | null;
  stage: string | null;
  currency: string | null;
  assignee: string | null; // "unassigned" or user UUID
  sort: DealListSort;
  page: number;
}

export interface DealListResult {
  deals: DealListItem[];
  folders: DealListFolder[];
  allCount: number;
  activeFolder: DealListFolder | "all";
  filters: NormalizedDealListFilters;
  hasActiveFilters: boolean;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  options: {
    sectors: string[];
    stages: string[];
    currencies: string[];
    assignees: Array<{ id: string; name: string }>;
    rejectionReasons: string[];
  };
  networkSettings: {
    timeZone: string;
    brandColour: string;
  };
}

const uuidSchema = z.string().uuid();
const sortSchema = z.enum(["newest", "oldest", "company_asc"]);

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function parsePage(value: number | string | undefined): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1) {
      return parsed;
    }
  }
  return 1;
}

export async function listDeals(
  actor: Actor,
  input: DealListFiltersInput = {}
): Promise<DealListResult> {
  authorize(actor, "pipeline.view", { networkId: actor.networkId });

  const networkId = actor.networkId;

  const [settingsRow, folderRows, folderCountRows, assigneeRows] = await Promise.all([
    db
      .select({ settings: networkSettings.settings })
      .from(networkSettings)
      .where(eq(networkSettings.networkId, networkId))
      .limit(1),
    db
      .select({
        id: folders.id,
        name: folders.name,
        type: folders.type,
        position: folders.position,
        visibleToMembers: folders.visibleToMembers,
      })
      .from(folders)
      .where(eq(folders.networkId, networkId))
      .orderBy(asc(folders.position), asc(folders.createdAt)),
    db
      .select({
        folderId: deals.folderId,
        total: count(),
      })
      .from(deals)
      .where(eq(deals.networkId, networkId))
      .groupBy(deals.folderId),
    db
      .select({
        id: users.id,
        name: users.name,
      })
      .from(users)
      .where(
        and(
          eq(users.networkId, networkId),
          inArray(users.role, ["admin", "analyst"]),
          ne(users.status, "disabled")
        )
      )
      .orderBy(asc(users.name)),
  ]);

  const settings = parseNetworkSettings(settingsRow[0]?.settings);
  const countsByFolder = new Map<string, number>();
  let allCount = 0;
  for (const row of folderCountRows) {
    const c = Number(row.total);
    countsByFolder.set(row.folderId, c);
    allCount += c;
  }

  const foldersWithCounts: DealListFolder[] = folderRows.map((folder) => ({
    ...folder,
    count: countsByFolder.get(folder.id) ?? 0,
  }));

  const inboxFolder =
    foldersWithCounts.find((f) => f.type === "inbox") ?? foldersWithCounts[0] ?? null;

  let activeFolder: DealListFolder | "all";
  if (input.folder === "all") {
    activeFolder = "all";
  } else {
    const parsedFolderId = uuidSchema.safeParse(input.folder);
    const matched = parsedFolderId.success
      ? foldersWithCounts.find((f) => f.id === parsedFolderId.data)
      : undefined;
    activeFolder = matched ?? inboxFolder ?? "all";
  }

  const q =
    typeof input.q === "string"
      ? input.q.replace(/\u0000/g, "").trim().slice(0, 100)
      : "";
  const sector =
    typeof input.sector === "string" && settings.deals.sectors.includes(input.sector)
      ? input.sector
      : null;
  const stage =
    typeof input.stage === "string" && settings.deals.stages.includes(input.stage)
      ? input.stage
      : null;
  const currency =
    typeof input.currency === "string" && settings.deals.currencies.includes(input.currency)
      ? input.currency
      : null;

  let assignee: string | null = null;
  if (input.assignee === "unassigned") {
    assignee = "unassigned";
  } else {
    const parsedAssigneeId = uuidSchema.safeParse(input.assignee);
    if (
      parsedAssigneeId.success &&
      assigneeRows.some((u) => u.id === parsedAssigneeId.data)
    ) {
      assignee = parsedAssigneeId.data;
    }
  }

  const parsedSort = sortSchema.safeParse(input.sort);
  const sort: DealListSort = parsedSort.success ? parsedSort.data : "newest";

  const requestedPage = parsePage(input.page);

  const conditions: SQL[] = [eq(deals.networkId, networkId)];

  if (activeFolder !== "all") {
    conditions.push(eq(deals.folderId, activeFolder.id));
  }
  if (q.length > 0) {
    const escaped = `%${escapeLikePattern(q)}%`;
    conditions.push(sql`${deals.companyName} ILIKE ${escaped} ESCAPE '\\'`);
  }
  if (sector) {
    conditions.push(eq(deals.sector, sector));
  }
  if (stage) {
    conditions.push(eq(deals.stage, stage));
  }
  if (currency) {
    conditions.push(eq(deals.currency, currency));
  }
  if (assignee === "unassigned") {
    conditions.push(isNull(deals.assignedTo));
  } else if (assignee) {
    conditions.push(eq(deals.assignedTo, assignee));
  }

  const whereClause = and(...conditions);

  const [totalRow] = await db
    .select({ total: count() })
    .from(deals)
    .where(whereClause);

  const totalItems = Number(totalRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / DEALS_PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * DEALS_PAGE_SIZE;

  const orderBy =
    sort === "oldest"
      ? [asc(deals.createdAt), asc(deals.id)]
      : sort === "company_asc"
        ? [asc(sql`lower(${deals.companyName})`), asc(deals.id)]
        : [desc(deals.createdAt), desc(deals.id)];

  const rows = await db
    .select({
      id: deals.id,
      companyName: deals.companyName,
      folderId: deals.folderId,
      folderName: folders.name,
      folderType: folders.type,
      sector: deals.sector,
      stage: deals.stage,
      askAmount: deals.askAmount,
      currency: deals.currency,
      country: deals.country,
      assignedToId: deals.assignedTo,
      assignedToName: users.name,
      createdAt: deals.createdAt,
    })
    .from(deals)
    .innerJoin(
      folders,
      and(eq(deals.folderId, folders.id), eq(folders.networkId, networkId))
    )
    .leftJoin(
      users,
      and(eq(deals.assignedTo, users.id), eq(users.networkId, networkId))
    )
    .where(whereClause)
    .orderBy(...orderBy)
    .limit(DEALS_PAGE_SIZE)
    .offset(offset);

  const hasActiveFilters = Boolean(q || sector || stage || currency || assignee);

  return {
    deals: rows,
    folders: foldersWithCounts,
    allCount,
    activeFolder,
    filters: {
      folder: activeFolder === "all" ? "all" : activeFolder.id,
      q,
      sector,
      stage,
      currency,
      assignee,
      sort,
      page,
    },
    hasActiveFilters,
    pagination: {
      page,
      pageSize: DEALS_PAGE_SIZE,
      totalItems,
      totalPages,
    },
    options: {
      sectors: settings.deals.sectors,
      stages: settings.deals.stages,
      currencies: settings.deals.currencies,
      assignees: assigneeRows,
      rejectionReasons: settings.deals.rejectionReasons,
    },
    networkSettings: {
      timeZone: settings.identity.timeZone,
      brandColour: settings.identity.brandColour,
    },
  };
}
