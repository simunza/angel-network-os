import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  committeeMembers,
  committees,
  deals,
  documents,
  folders,
  networkSettings,
  users,
} from "@/db/schema";
import { loadDealAccess } from "@/lib/deals/access";
import {
  getAllowedEmailTemplates,
  type DealEmailTemplateKey,
} from "@/lib/deals/email";
import {
  listDealNotes,
  listDealTimeline,
  type DealNoteItem,
  type DealTimelineEntry,
} from "@/lib/deals/timeline";
import {
  can,
  canSeeFounderContact,
  type Actor,
  type DocumentKind,
} from "@/lib/permissions";
import { listDealReviews, type DealReview } from "@/lib/reviews/detail";
import { suggestedStage, type Decision } from "@/lib/reviews/outcome";
import { parseNetworkSettings } from "@/lib/settings/schema";

const uuidSchema = z.string().uuid();

export interface DealDocumentSummary {
  id: string;
  kind: DocumentKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
}

export interface DealDetailBase {
  id: string;
  companyName: string;
  folderId: string;
  folderName: string;
  folderType: "inbox" | "working" | "invested" | "rejected" | "on_hold";
  askAmount: string;
  currency: string;
  sector: string;
  stage: string;
  instrument: string;
  country: string;
  city: string | null;
  summary: string;
  founderName: string;
  assignedToId: string | null;
  assignedToName: string | null;
  folderChangedAt: Date;
  createdAt: Date;
}

export interface StaffDealDetail extends DealDetailBase {
  founderEmail: string;
  founderPhone: string | null;
  rejectionReason: string | null;
}

export type DealDetail = DealDetailBase | StaffDealDetail;

export interface DealMoveFolderOption {
  id: string;
  name: string;
  type: "inbox" | "working" | "invested" | "rejected" | "on_hold";
  visibleToMembers: boolean;
}

export interface StageDecisionSuggestion {
  outcome: Decision;
  folderId: string | null;
  folderName: string | null;
}

export interface DealDetailResult {
  deal: DealDetail;
  documents: DealDocumentSummary[];
  /** Why a committee member can't see the documents. Null for everyone else. */
  documentsHeldBack: "unanswered" | "conflict" | null;
  reviews: DealReview[];
  currentStageCommittee: {
    id: string;
    name: string;
    memberCount: number;
  } | null;
  stageDecisionSuggestion: StageDecisionSuggestion | null;
  notes: DealNoteItem[];
  timeline: DealTimelineEntry[];
  permissions: {
    canAssign: boolean;
    canMove: boolean;
    canReadNotes: boolean;
    canAddNote: boolean;
    canReadTimeline: boolean;
    canReadReviews: boolean;
    canManageReviews: boolean;
  };
  assignees: Array<{ id: string; name: string }>;
  moveFolders: DealMoveFolderOption[];
  rejectionReasons: string[];
  allowedEmailTemplates: DealEmailTemplateKey[];
  networkSettings: {
    timeZone: string;
    brandColour: string;
    conflictBlocksDocuments: boolean;
  };
}

export async function getDeal(
  actor: Actor,
  dealId: string
): Promise<DealDetailResult | null> {
  if (!uuidSchema.safeParse(dealId).success) {
    return null;
  }

  const networkId = actor.networkId;
  const access = await loadDealAccess(networkId, dealId, actor.id);
  if (!access || !can(actor, "deal.view", access.resource)) {
    return null;
  }

  const showStaffFields = canSeeFounderContact(actor, networkId);
  const canAssign = can(actor, "deal.assign_analyst", { networkId });
  const canMove = can(actor, "deal.move", { networkId });
  const canReadNotes = can(actor, "deal.note", access.resource);
  const canAddNote = can(actor, "deal.note_add", access.resource);
  const canReadTimeline = can(actor, "deal.timeline_read", { networkId });
  const canReadReviews = can(actor, "review.conflicts_read", access.resource);
  const canManageReviews = can(actor, "review.manage", { networkId });
  const stageCommitteeId = access.resource.folderCommitteeId ?? null;

  const [
    dealRow,
    docRows,
    settingsRow,
    dealReviews,
    stageCommitteeRow,
    stageCommitteeSeats,
    dealNotes,
    timeline,
    assigneeRows,
    folderRows,
  ] = await Promise.all([
    showStaffFields
      ? db
          .select({
            id: deals.id,
            companyName: deals.companyName,
            folderId: deals.folderId,
            folderName: folders.name,
            folderType: folders.type,
            askAmount: deals.askAmount,
            currency: deals.currency,
            sector: deals.sector,
            stage: deals.stage,
            instrument: deals.instrument,
            country: deals.country,
            city: deals.city,
            summary: deals.summary,
            founderName: deals.founderName,
            founderEmail: deals.founderEmail,
            founderPhone: deals.founderPhone,
            rejectionReason: deals.rejectionReason,
            assignedToId: deals.assignedTo,
            assignedToName: users.name,
            folderChangedAt: deals.folderChangedAt,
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
          .where(and(eq(deals.networkId, networkId), eq(deals.id, dealId)))
          .limit(1)
      : db
          .select({
            id: deals.id,
            companyName: deals.companyName,
            folderId: deals.folderId,
            folderName: folders.name,
            folderType: folders.type,
            askAmount: deals.askAmount,
            currency: deals.currency,
            sector: deals.sector,
            stage: deals.stage,
            instrument: deals.instrument,
            country: deals.country,
            city: deals.city,
            summary: deals.summary,
            founderName: deals.founderName,
            assignedToId: deals.assignedTo,
            assignedToName: users.name,
            folderChangedAt: deals.folderChangedAt,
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
          .where(and(eq(deals.networkId, networkId), eq(deals.id, dealId)))
          .limit(1),
    db
      .select({
        id: documents.id,
        kind: documents.kind,
        fileName: documents.fileName,
        mimeType: documents.mimeType,
        sizeBytes: documents.sizeBytes,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .where(
        and(
          eq(documents.networkId, networkId),
          eq(documents.dealId, dealId),
          isNull(documents.reportId)
        )
      )
      .orderBy(asc(documents.createdAt)),
    db
      .select({ settings: networkSettings.settings })
      .from(networkSettings)
      .where(eq(networkSettings.networkId, networkId))
      .limit(1),
    listDealReviews(actor, dealId, access.resource),
    canManageReviews && stageCommitteeId
      ? db
          .select({ id: committees.id, name: committees.name })
          .from(committees)
          .where(
            and(
              eq(committees.networkId, networkId),
              eq(committees.id, stageCommitteeId)
            )
          )
          .limit(1)
      : Promise.resolve([]),
    canManageReviews && stageCommitteeId
      ? db
          .select({ userId: committeeMembers.userId })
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
              eq(committeeMembers.committeeId, stageCommitteeId),
              eq(users.role, "member"),
              eq(users.status, "active")
            )
          )
      : Promise.resolve([]),
    listDealNotes(actor, dealId, access.resource),
    listDealTimeline(actor, dealId),
    canAssign
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(
            and(
              eq(users.networkId, networkId),
              inArray(users.role, ["admin", "analyst"]),
              ne(users.status, "disabled")
            )
          )
          .orderBy(asc(users.name))
      : Promise.resolve([]),
    canMove
      ? db
          .select({
            id: folders.id,
            name: folders.name,
            type: folders.type,
            visibleToMembers: folders.visibleToMembers,
          })
          .from(folders)
          .where(eq(folders.networkId, networkId))
          .orderBy(asc(folders.position), asc(folders.createdAt))
      : Promise.resolve([]),
  ]);

  const deal = dealRow[0];
  if (!deal) {
    return null;
  }

  const allowedDocuments = docRows.filter((doc) =>
    can(actor, "document.view", {
      ...access.resource,
      documentKind: doc.kind,
    })
  );

  const settings = parseNetworkSettings(settingsRow[0]?.settings);

  const { documentAccess } = access.resource;
  const documentsHeldBack =
    !showStaffFields &&
    can(actor, "review.conflicts_read", access.resource) &&
    documentAccess !== undefined &&
    documentAccess !== "open"
      ? documentAccess
      : null;

  const currentStageCommittee =
    stageCommitteeRow[0]
      ? {
          id: stageCommitteeRow[0].id,
          name: stageCommitteeRow[0].name,
          memberCount: stageCommitteeSeats.length,
        }
      : null;

  const hasUnfinishedReview = dealReviews.some(
    (r) => r.status === "open" || r.status === "closed"
  );
  const newestDecided = dealReviews.find((r) => r.status === "decided");
  let stageDecisionSuggestion: StageDecisionSuggestion | null = null;
  if (
    canMove &&
    !hasUnfinishedReview &&
    newestDecided &&
    newestDecided.outcome &&
    newestDecided.folderId === deal.folderId &&
    newestDecided.record?.decision?.decidedAt &&
    new Date(newestDecided.record.decision.decidedAt).getTime() >=
      deal.folderChangedAt.getTime()
  ) {
    const suggestedId = suggestedStage(
      folderRows,
      deal.folderId,
      newestDecided.outcome
    );
    const suggestedFolder = suggestedId
      ? folderRows.find((f) => f.id === suggestedId) ?? null
      : null;
    stageDecisionSuggestion = {
      outcome: newestDecided.outcome,
      folderId: suggestedFolder?.id ?? null,
      folderName: suggestedFolder?.name ?? null,
    };
  }

  return {
    deal,
    documents: allowedDocuments,
    documentsHeldBack,
    reviews: dealReviews,
    currentStageCommittee,
    stageDecisionSuggestion,
    notes: dealNotes,
    timeline,
    permissions: {
      canAssign,
      canMove,
      canReadNotes,
      canAddNote,
      canReadTimeline,
      canReadReviews,
      canManageReviews,
    },
    assignees: assigneeRows,
    moveFolders: folderRows,
    rejectionReasons: canMove ? settings.deals.rejectionReasons : [],
    allowedEmailTemplates: getAllowedEmailTemplates(actor, deal.folderType),
    networkSettings: {
      timeZone: settings.identity.timeZone,
      brandColour: settings.identity.brandColour,
      conflictBlocksDocuments: settings.reviews.conflictBlocksDocuments,
    },
  };
}
