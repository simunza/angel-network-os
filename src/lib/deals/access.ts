import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  committeeReviews,
  conflictDeclarations,
  deals,
  folders,
  networkSettings,
} from "@/db/schema";
import type { PermissionResource } from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";

/**
 * Loads the facts that decide what an actor may do with a deal: the network,
 * the folder's committee, whether the folder is visible to members, and the
 * committees that have reviewed the deal. Returns null when the deal doesn't
 * exist in this network. Every deal query must call this before can().
 */
export async function loadDealAccess(
  networkId: string,
  dealId: string,
  actorId: string
): Promise<{
  dealId: string;
  folderId: string;
  resource: PermissionResource;
} | null> {
  const [deal] = await db
    .select({
      dealId: deals.id,
      folderId: deals.folderId,
      folderCommitteeId: folders.committeeId,
      visibleToMembers: folders.visibleToMembers,
    })
    .from(deals)
    .innerJoin(
      folders,
      and(eq(deals.folderId, folders.id), eq(folders.networkId, networkId))
    )
    .where(and(eq(deals.networkId, networkId), eq(deals.id, dealId)))
    .limit(1);

  if (!deal) {
    return null;
  }

  const reviewRows = await db
    .select({
      committeeId: committeeReviews.committeeId,
      hasConflict: conflictDeclarations.hasConflict,
    })
    .from(committeeReviews)
    .leftJoin(
      conflictDeclarations,
      and(
        eq(conflictDeclarations.reviewId, committeeReviews.id),
        eq(conflictDeclarations.networkId, networkId),
        eq(conflictDeclarations.userId, actorId)
      )
    )
    .where(
      and(
        eq(committeeReviews.networkId, networkId),
        eq(committeeReviews.dealId, dealId),
        // A cancelled review gives nobody lasting access.
        ne(committeeReviews.status, "cancelled")
      )
    );

  const [settingsRow] = await db
    .select({ settings: networkSettings.settings })
    .from(networkSettings)
    .where(eq(networkSettings.networkId, networkId))
    .limit(1);
  const { conflictBlocksDocuments } = parseNetworkSettings(
    settingsRow?.settings
  ).reviews;
  const conflictedOnDeal = reviewRows.some((row) => row.hasConflict === true);
  const clearedOnDeal = reviewRows.some((row) => row.hasConflict === false);

  return {
    dealId: deal.dealId,
    folderId: deal.folderId,
    resource: {
      networkId,
      folderCommitteeId: deal.folderCommitteeId,
      visibleToMembers: deal.visibleToMembers,
      reviewedCommitteeIds: reviewRows.flatMap((row) =>
        row.committeeId ? [row.committeeId] : []
      ),
      conflictedOnDeal,
      documentAccess: !conflictBlocksDocuments
        ? "open"
        : conflictedOnDeal
          ? "conflict"
          : clearedOnDeal
            ? "open"
            : "unanswered",
    },
  };
}
