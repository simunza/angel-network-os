import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, folders, messages, notes, users } from "@/db/schema";
import { t } from "@/lib/i18n";
import { can, type Actor, type PermissionResource } from "@/lib/permissions";
import type { Decision } from "@/lib/reviews/outcome";

export interface DealNoteItem {
  id: string;
  body: string;
  authorName: string;
  folderName: string;
  createdAt: Date;
}

export type DealTimelineEntry =
  | {
      id: string;
      kind: "submitted";
      actorLabel: string;
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "moved";
      actorLabel: string;
      fromFolderName: string | null;
      toFolderName: string | null;
      rejectionReason: string | null;
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "assigned";
      actorLabel: string;
      newAssigneeName: string | null;
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "email";
      actorLabel: string;
      subject: string;
      status: "queued" | "sent" | "failed";
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "review_opened";
      actorLabel: string;
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "review_closed";
      actorLabel: string;
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "review_decided";
      actorLabel: string;
      outcome: Decision | null;
      occurredAt: Date;
    }
  | {
      id: string;
      kind: "review_cancelled";
      actorLabel: string;
      occurredAt: Date;
    };

export async function listDealNotes(
  actor: Actor,
  dealId: string,
  accessResource: PermissionResource
): Promise<DealNoteItem[]> {
  if (!can(actor, "deal.note", accessResource)) {
    return [];
  }

  const networkId = actor.networkId;
  const rows = await db
    .select({
      id: notes.id,
      body: notes.body,
      authorName: users.name,
      folderName: folders.name,
      createdAt: notes.createdAt,
    })
    .from(notes)
    .innerJoin(
      users,
      and(eq(notes.authorId, users.id), eq(users.networkId, networkId))
    )
    .innerJoin(
      folders,
      and(eq(notes.folderId, folders.id), eq(folders.networkId, networkId))
    )
    .where(and(eq(notes.networkId, networkId), eq(notes.dealId, dealId)))
    .orderBy(desc(notes.createdAt), desc(notes.id));

  return rows;
}

export async function listDealTimeline(
  actor: Actor,
  dealId: string
): Promise<DealTimelineEntry[]> {
  if (!can(actor, "deal.timeline_read", { networkId: actor.networkId })) {
    return [];
  }

  const networkId = actor.networkId;

  const [auditRows, messageRows] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        metadata: auditLogs.metadata,
        actorName: users.name,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(
        users,
        and(eq(auditLogs.actorId, users.id), eq(users.networkId, networkId))
      )
      .where(
        and(
          eq(auditLogs.networkId, networkId),
          eq(auditLogs.entityType, "deal"),
          eq(auditLogs.entityId, dealId),
          inArray(auditLogs.action, [
            "deal.submitted",
            "deal.moved",
            "deal.assigned",
            "review.opened",
            "review.closed",
            "review.decided",
            "review.cancelled",
          ])
        )
      )
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)),
    db
      .select({
        id: messages.id,
        subject: messages.subject,
        status: messages.status,
        senderName: users.name,
        sentAt: messages.sentAt,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .leftJoin(
        users,
        and(eq(messages.sentBy, users.id), eq(users.networkId, networkId))
      )
      .where(and(eq(messages.networkId, networkId), eq(messages.dealId, dealId)))
      .orderBy(desc(messages.createdAt), desc(messages.id)),
  ]);

  const assigneeIds = new Set<string>();
  for (const row of auditRows) {
    if (row.action === "deal.assigned") {
      const nextId = row.metadata?.newAssigneeId;
      if (typeof nextId === "string" && nextId.length > 0) {
        assigneeIds.add(nextId);
      }
    }
  }

  const assigneeNameById = new Map<string, string>();
  if (assigneeIds.size > 0) {
    const assigneeRows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(
        and(
          eq(users.networkId, networkId),
          inArray(users.id, Array.from(assigneeIds))
        )
      );
    for (const u of assigneeRows) {
      assigneeNameById.set(u.id, u.name);
    }
  }

  const entries: DealTimelineEntry[] = [];

  for (const row of auditRows) {
    if (row.action === "deal.submitted") {
      entries.push({
        id: `audit-${row.id}`,
        kind: "submitted",
        actorLabel: t("deals.actions.actorFounder"),
        occurredAt: row.createdAt,
      });
    } else if (row.action === "deal.moved") {
      entries.push({
        id: `audit-${row.id}`,
        kind: "moved",
        actorLabel: row.actorName ?? t("deals.actions.actorStaff"),
        fromFolderName:
          typeof row.metadata?.fromFolderName === "string"
            ? row.metadata.fromFolderName
            : null,
        toFolderName:
          typeof row.metadata?.toFolderName === "string"
            ? row.metadata.toFolderName
            : null,
        rejectionReason:
          typeof row.metadata?.rejectionReason === "string"
            ? row.metadata.rejectionReason
            : null,
        occurredAt: row.createdAt,
      });
    } else if (row.action === "deal.assigned") {
      const nextId =
        typeof row.metadata?.newAssigneeId === "string"
          ? row.metadata.newAssigneeId
          : null;
      entries.push({
        id: `audit-${row.id}`,
        kind: "assigned",
        actorLabel: row.actorName ?? t("deals.actions.actorStaff"),
        newAssigneeName: nextId ? (assigneeNameById.get(nextId) ?? null) : null,
        occurredAt: row.createdAt,
      });
    } else if (row.action === "review.opened") {
      entries.push({
        id: `audit-${row.id}`,
        kind: "review_opened",
        actorLabel: row.actorName ?? t("deals.actions.actorStaff"),
        occurredAt: row.createdAt,
      });
    } else if (row.action === "review.closed") {
      entries.push({
        id: `audit-${row.id}`,
        kind: "review_closed",
        actorLabel: row.actorName ?? t("deals.actions.actorStaff"),
        occurredAt: row.createdAt,
      });
    } else if (row.action === "review.decided") {
      const rawOutcome = row.metadata?.outcome;
      const outcome: Decision | null =
        rawOutcome === "proceed" ||
        rawOutcome === "hold" ||
        rawOutcome === "reject"
          ? rawOutcome
          : null;
      entries.push({
        id: `audit-${row.id}`,
        kind: "review_decided",
        actorLabel: row.actorName ?? t("deals.actions.actorStaff"),
        outcome,
        occurredAt: row.createdAt,
      });
    } else if (row.action === "review.cancelled") {
      entries.push({
        id: `audit-${row.id}`,
        kind: "review_cancelled",
        actorLabel: row.actorName ?? t("deals.actions.actorStaff"),
        occurredAt: row.createdAt,
      });
    }
  }

  for (const msg of messageRows) {
    entries.push({
      id: `msg-${msg.id}`,
      kind: "email",
      actorLabel: msg.senderName ?? t("deals.actions.actorAutomatic"),
      subject: msg.subject,
      status: msg.status,
      occurredAt: msg.sentAt ?? msg.createdAt,
    });
  }

  entries.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  return entries;
}
