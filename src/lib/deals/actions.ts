import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  committeeReviews,
  deals,
  folders,
  networkSettings,
  notes,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { loadDealAccess } from "@/lib/deals/access";
import { authorize, can, ForbiddenError, type Actor } from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";

const uuidSchema = z.string().uuid();

export type DealActionErrorCode =
  | "not_found"
  | "invalid_input"
  | "invalid_assignee"
  | "invalid_folder"
  | "same_folder"
  | "reason_required"
  | "reason_not_allowed"
  | "invalid_reason"
  | "conflict"
  | "review_open";

export class DealActionError extends Error {
  readonly code: DealActionErrorCode;

  constructor(code: DealActionErrorCode, message: string) {
    super(message);
    this.name = "DealActionError";
    this.code = code;
  }
}

export interface ActionAuditOptions {
  ipAddress?: string | null;
}

export async function assignDeal(
  actor: Actor,
  input: { dealId: string; assigneeId: string | null },
  options: ActionAuditOptions = {}
): Promise<{ dealId: string; assigneeId: string | null }> {
  authorize(actor, "deal.assign_analyst", { networkId: actor.networkId });

  if (!uuidSchema.safeParse(input.dealId).success) {
    throw new DealActionError("not_found", "Deal not found");
  }
  if (
    input.assigneeId !== null &&
    !uuidSchema.safeParse(input.assigneeId).success
  ) {
    throw new DealActionError("invalid_assignee", "Invalid assignee");
  }

  const networkId = actor.networkId;

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select({
        id: deals.id,
        assignedTo: deals.assignedTo,
      })
      .from(deals)
      .where(and(eq(deals.networkId, networkId), eq(deals.id, input.dealId)))
      .limit(1);

    if (!deal) {
      throw new DealActionError("not_found", "Deal not found");
    }

    if (input.assigneeId !== null) {
      const [assignee] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.networkId, networkId),
            eq(users.id, input.assigneeId),
            inArray(users.role, ["admin", "analyst"]),
            ne(users.status, "disabled")
          )
        )
        .limit(1);

      if (!assignee) {
        throw new DealActionError(
          "invalid_assignee",
          "Assignee must be an active admin or analyst in this network"
        );
      }
    }

    await tx
      .update(deals)
      .set({
        assignedTo: input.assigneeId,
        updatedAt: new Date(),
      })
      .where(and(eq(deals.networkId, networkId), eq(deals.id, deal.id)));

    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "deal.assigned",
      entityType: "deal",
      entityId: deal.id,
      metadata: {
        previousAssigneeId: deal.assignedTo,
        newAssigneeId: input.assigneeId,
      },
      ipAddress: options.ipAddress ?? null,
    });

    return { dealId: deal.id, assigneeId: input.assigneeId };
  });
}

export async function addNote(
  actor: Actor,
  input: { dealId: string; body: string },
  options: ActionAuditOptions = {}
): Promise<{ noteId: string; dealId: string; folderId: string }> {
  if (!uuidSchema.safeParse(input.dealId).success) {
    throw new DealActionError("not_found", "Deal not found");
  }

  const networkId = actor.networkId;
  const access = await loadDealAccess(networkId, input.dealId, actor.id);
  if (!access || !can(actor, "deal.view", access.resource)) {
    throw new DealActionError("not_found", "Deal not found");
  }
  if (!can(actor, "deal.note_add", access.resource)) {
    throw new ForbiddenError();
  }

  const trimmed =
    typeof input.body === "string"
      ? input.body.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim()
      : "";
  if (trimmed.length < 1 || trimmed.length > 5000) {
    throw new DealActionError(
      "invalid_input",
      "Note must be between 1 and 5,000 characters"
    );
  }

  return db.transaction(async (tx) => {
    const [deal] = await tx
      .select({ id: deals.id, folderId: deals.folderId })
      .from(deals)
      .where(and(eq(deals.networkId, networkId), eq(deals.id, input.dealId)))
      .limit(1);

    if (!deal) {
      throw new DealActionError("not_found", "Deal not found");
    }

    const [created] = await tx
      .insert(notes)
      .values({
        networkId,
        dealId: deal.id,
        authorId: actor.id,
        folderId: deal.folderId,
        body: trimmed,
      })
      .returning({ id: notes.id });

    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "deal.note_added",
      entityType: "note",
      entityId: created.id,
      metadata: {
        dealId: deal.id,
        folderId: deal.folderId,
      },
      ipAddress: options.ipAddress ?? null,
    });

    return { noteId: created.id, dealId: deal.id, folderId: deal.folderId };
  });
}

export async function moveDeal(
  actor: Actor,
  input: {
    dealId: string;
    fromFolderId: string;
    toFolderId: string;
    rejectionReason?: string | null;
  },
  options: ActionAuditOptions = {}
): Promise<{
  dealId: string;
  toFolderId: string;
  stageEmailTemplate: string | null;
}> {
  authorize(actor, "deal.move", { networkId: actor.networkId });

  if (
    !uuidSchema.safeParse(input.dealId).success ||
    !uuidSchema.safeParse(input.fromFolderId).success ||
    !uuidSchema.safeParse(input.toFolderId).success
  ) {
    throw new DealActionError("invalid_folder", "Invalid move parameters");
  }

  if (input.fromFolderId === input.toFolderId) {
    throw new DealActionError(
      "same_folder",
      "The deal is already in that folder"
    );
  }

  const networkId = actor.networkId;
  const trimmedReason =
    typeof input.rejectionReason === "string"
      ? input.rejectionReason.trim()
      : "";

  return db.transaction(async (tx) => {
    const [dealRow, targetFolderRow, settingsRow] = await Promise.all([
      tx
        .select({
          id: deals.id,
          folderId: deals.folderId,
        })
        .from(deals)
        .where(and(eq(deals.networkId, networkId), eq(deals.id, input.dealId)))
        .limit(1)
        .for("update"),
      tx
        .select({
          id: folders.id,
          name: folders.name,
          type: folders.type,
          stageEmailTemplate: folders.stageEmailTemplate,
        })
        .from(folders)
        .where(
          and(eq(folders.networkId, networkId), eq(folders.id, input.toFolderId))
        )
        .limit(1),
      tx
        .select({ settings: networkSettings.settings })
        .from(networkSettings)
        .where(eq(networkSettings.networkId, networkId))
        .limit(1),
    ]);

    const deal = dealRow[0];
    if (!deal) {
      throw new DealActionError("not_found", "Deal not found");
    }

    const targetFolder = targetFolderRow[0];
    if (!targetFolder) {
      throw new DealActionError("invalid_folder", "Target folder not found");
    }

    const [activeReview] = await tx
      .select({ id: committeeReviews.id })
      .from(committeeReviews)
      .where(
        and(
          eq(committeeReviews.networkId, networkId),
          eq(committeeReviews.dealId, deal.id),
          inArray(committeeReviews.status, ["open", "closed"])
        )
      )
      .limit(1);
    if (activeReview) {
      throw new DealActionError("review_open", "Finish the vote first");
    }

    const settings = parseNetworkSettings(settingsRow[0]?.settings);
    const isRejectedTarget = targetFolder.type === "rejected";

    if (isRejectedTarget) {
      authorize(actor, "deal.reject", { networkId });
      if (!trimmedReason) {
        throw new DealActionError(
          "reason_required",
          "Choose a rejection reason"
        );
      }
      if (!settings.deals.rejectionReasons.includes(trimmedReason)) {
        throw new DealActionError(
          "invalid_reason",
          "Invalid rejection reason"
        );
      }
    } else if (trimmedReason.length > 0) {
      throw new DealActionError(
        "reason_not_allowed",
        "A rejection reason can only be set when moving to a rejected folder"
      );
    }

    const [fromFolder] = await tx
      .select({ id: folders.id, name: folders.name })
      .from(folders)
      .where(
        and(eq(folders.networkId, networkId), eq(folders.id, input.fromFolderId))
      )
      .limit(1);

    const now = new Date();
    const updated = await tx
      .update(deals)
      .set({
        folderId: targetFolder.id,
        folderChangedAt: now,
        rejectionReason: isRejectedTarget ? trimmedReason : null,
        rejectedAt: isRejectedTarget ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(deals.networkId, networkId),
          eq(deals.id, deal.id),
          eq(deals.folderId, input.fromFolderId)
        )
      )
      .returning({ id: deals.id });

    if (updated.length === 0) {
      throw new DealActionError(
        "conflict",
        "This deal was already moved by someone else. Refresh to see its current folder."
      );
    }

    await writeAuditLog(tx, {
      networkId,
      actorId: actor.id,
      action: "deal.moved",
      entityType: "deal",
      entityId: deal.id,
      metadata: {
        fromFolderId: input.fromFolderId,
        fromFolderName: fromFolder?.name ?? null,
        toFolderId: targetFolder.id,
        toFolderName: targetFolder.name,
        ...(isRejectedTarget ? { rejectionReason: trimmedReason } : {}),
      },
      ipAddress: options.ipAddress ?? null,
    });

    return {
      dealId: deal.id,
      toFolderId: targetFolder.id,
      stageEmailTemplate: targetFolder.stageEmailTemplate,
    };
  });
}
