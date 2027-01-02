import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { deals, documents, networkSettings } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { loadDealAccess } from "@/lib/deals/access";
import { can, type Actor, type DocumentKind } from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";
import { getSignedDownloadUrl } from "@/lib/storage/s3";

const uuidSchema = z.string().uuid();

export interface OpenedDocument {
  url: string;
  fileName: string;
  mimeType: string;
}

export interface DocumentViewerMeta {
  document: {
    id: string;
    dealId: string;
    companyName: string;
    kind: DocumentKind;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  };
  networkSettings: {
    timeZone: string;
    brandColour: string;
  };
}

/**
 * Checks access to a deal document on page load without writing an audit entry.
 * Returns null if the IDs are malformed, don't match, belong to a report,
 * belong to another network, or the actor lacks document.view permission.
 */
export async function getDealDocumentForViewer(
  actor: Actor,
  dealId: string,
  documentId: string
): Promise<DocumentViewerMeta | null> {
  if (
    !uuidSchema.safeParse(dealId).success ||
    !uuidSchema.safeParse(documentId).success
  ) {
    return null;
  }

  const networkId = actor.networkId;
  const [docRow, settingsRow] = await Promise.all([
    db
      .select({
        id: documents.id,
        dealId: documents.dealId,
        kind: documents.kind,
        fileName: documents.fileName,
        mimeType: documents.mimeType,
        sizeBytes: documents.sizeBytes,
        companyName: deals.companyName,
      })
      .from(documents)
      .innerJoin(
        deals,
        and(eq(documents.dealId, deals.id), eq(deals.networkId, networkId))
      )
      .where(
        and(
          eq(documents.networkId, networkId),
          eq(documents.id, documentId),
          eq(documents.dealId, dealId),
          isNull(documents.reportId)
        )
      )
      .limit(1),
    db
      .select({ settings: networkSettings.settings })
      .from(networkSettings)
      .where(eq(networkSettings.networkId, networkId))
      .limit(1),
  ]);

  const doc = docRow[0];
  if (!doc || !doc.dealId) {
    return null;
  }

  const access = await loadDealAccess(networkId, doc.dealId, actor.id);
  if (
    !access ||
    !can(actor, "document.view", {
      ...access.resource,
      documentKind: doc.kind,
    })
  ) {
    return null;
  }

  const settings = parseNetworkSettings(settingsRow[0]?.settings);

  return {
    document: {
      id: doc.id,
      dealId: doc.dealId,
      companyName: doc.companyName,
      kind: doc.kind,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
    },
    networkSettings: {
      timeZone: settings.identity.timeZone,
      brandColour: settings.identity.brandColour,
    },
  };
}

/**
 * Authorizes a deal document open, writes the document.viewed audit log entry,
 * and returns a short-lived signed download URL. Returns null for missing,
 * report-owned, cross-network, or unauthorized documents (writing no audit row).
 */
export async function openDealDocument(
  actor: Actor,
  documentId: string,
  options: {
    download?: boolean;
    ipAddress?: string | null;
  } = {}
): Promise<OpenedDocument | null> {
  if (!uuidSchema.safeParse(documentId).success) {
    return null;
  }

  const networkId = actor.networkId;
  const [doc] = await db
    .select({
      id: documents.id,
      dealId: documents.dealId,
      kind: documents.kind,
      storageKey: documents.storageKey,
      fileName: documents.fileName,
      mimeType: documents.mimeType,
    })
    .from(documents)
    .where(
      and(
        eq(documents.networkId, networkId),
        eq(documents.id, documentId),
        isNotNull(documents.dealId),
        isNull(documents.reportId)
      )
    )
    .limit(1);

  if (!doc || !doc.dealId) {
    return null;
  }

  const access = await loadDealAccess(networkId, doc.dealId, actor.id);
  if (
    !access ||
    !can(actor, "document.view", {
      ...access.resource,
      documentKind: doc.kind,
    })
  ) {
    return null;
  }

  await writeAuditLog(db, {
    networkId,
    actorId: actor.id,
    action: "document.viewed",
    entityType: "document",
    entityId: doc.id,
    metadata: { dealId: doc.dealId, kind: doc.kind },
    ipAddress: options.ipAddress ?? null,
  });

  const disposition = options.download
    ? "attachment"
    : doc.mimeType === "application/pdf"
      ? "inline"
      : "attachment";

  const url = await getSignedDownloadUrl({
    key: doc.storageKey,
    fileName: doc.fileName,
    disposition,
  });

  return {
    url,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
  };
}
