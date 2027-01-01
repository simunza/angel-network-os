import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { committeeReviews, deals, folders } from "@/db/schema";
import type { PermissionResource } from "@/lib/permissions";

/**
 * Loads the facts that decide what an actor may do with a deal: the network,
 * the folder's committee, whether the folder is visible to members, and the
 * committees that have reviewed the deal. Returns null when the deal doesn't
 * exist in this network. Every deal query must call this before can().
 */
export async function loadDealAccess(
  networkId: string,
  dealId: string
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
    .select({ committeeId: committeeReviews.committeeId })
    .from(committeeReviews)
    .where(
      and(
        eq(committeeReviews.networkId, networkId),
        eq(committeeReviews.dealId, dealId)
      )
    );

  return {
    dealId: deal.dealId,
    folderId: deal.folderId,
    resource: {
      networkId,
      folderCommitteeId: deal.folderCommitteeId,
      visibleToMembers: deal.visibleToMembers,
      reviewedCommitteeIds: reviewRows.map((row) => row.committeeId),
    },
  };
}
