import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import {
  auditLogs,
  documents,
  portfolioCompanies,
  reports,
} from "@/db/schema";
import * as auditModule from "@/lib/audit";
import {
  getDealDocumentForViewer,
  openDealDocument,
} from "@/lib/deals/document-open";
import { resetEnvCache } from "@/lib/env";
import * as s3Module from "@/lib/storage/s3";
import {
  createTestDeal,
  createTestDocument,
  createTestReview,
  createTestUser,
  createTestWorld,
} from "./helpers";

beforeAll(() => {
  process.env.STORAGE_ENDPOINT ??= "http://127.0.0.1:9000";
  process.env.STORAGE_BUCKET ??= "test-bucket";
  process.env.STORAGE_ACCESS_KEY_ID ??= "test-access-key";
  process.env.STORAGE_SECRET_ACCESS_KEY ??= "test-secret-key";
  resetEnvCache();
});

describe("openDealDocument and getDealDocumentForViewer", () => {
  it("refuses another network's document and writes no audit entry", async () => {
    const worldA = await createTestWorld("doc-iso-a");
    const worldB = await createTestWorld("doc-iso-b");

    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin@example.org",
      "admin"
    );
    const dealB = await createTestDeal(
      worldB.network.id,
      worldB.visibleFolder.id,
      "ForeignDocDeal"
    );
    const docB = await createTestDocument(
      worldB.network.id,
      dealB.id,
      "deck",
      "foreign-deck.pdf"
    );

    expect(await openDealDocument(adminA, docB.id)).toBeNull();
    expect(await openDealDocument(adminA, "not-a-uuid")).toBeNull();
    expect(
      await getDealDocumentForViewer(adminA, dealB.id, docB.id)
    ).toBeNull();

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, docB.id));
    expect(logs).toHaveLength(0);
  });

  it("writes exactly one audit entry per successful open and returns inline for PDFs, attachment for download or spreadsheets", async () => {
    const world = await createTestWorld("doc-audit");
    const { actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "AuditDeal"
    );
    const pdfDoc = await createTestDocument(
      world.network.id,
      deal.id,
      "deck",
      "pitch-deck.pdf"
    );
    const [xlsxDoc] = await db
      .insert(documents)
      .values({
        networkId: world.network.id,
        dealId: deal.id,
        kind: "financials",
        storageKey: "test/model.xlsx",
        fileName: "model.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        sizeBytes: 2048,
      })
      .returning();

    // Viewer check writes NO audit entry
    const viewerMeta = await getDealDocumentForViewer(
      analyst,
      deal.id,
      pdfDoc.id
    );
    expect(viewerMeta).not.toBeNull();
    expect(viewerMeta!.document.fileName).toBe("pitch-deck.pdf");
    const beforeOpenLogs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, pdfDoc.id));
    expect(beforeOpenLogs).toHaveLength(0);

    // Inline PDF open writes 1 audit entry
    const openedPdf = await openDealDocument(analyst, pdfDoc.id);
    expect(openedPdf).not.toBeNull();
    expect(openedPdf!.fileName).toBe("pitch-deck.pdf");
    expect(openedPdf!.mimeType).toBe("application/pdf");
    expect(openedPdf!.url).toContain("response-content-disposition=inline");

    const afterOneLogs = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.networkId, world.network.id),
          eq(auditLogs.entityId, pdfDoc.id),
          eq(auditLogs.action, "document.viewed")
        )
      );
    expect(afterOneLogs).toHaveLength(1);
    expect(afterOneLogs[0].entityType).toBe("document");
    expect(afterOneLogs[0].actorId).toBe(analyst.id);
    expect(afterOneLogs[0].metadata).toEqual({
      dealId: deal.id,
      kind: "deck",
    });

    // Forced download uses attachment
    const downloadedPdf = await openDealDocument(analyst, pdfDoc.id, {
      download: true,
    });
    expect(downloadedPdf).not.toBeNull();
    expect(downloadedPdf!.url).toContain(
      "response-content-disposition=attachment"
    );

    // Spreadsheet defaults to attachment
    const openedXlsx = await openDealDocument(analyst, xlsxDoc.id);
    expect(openedXlsx).not.toBeNull();
    expect(openedXlsx!.url).toContain("response-content-disposition=attachment");
  });

  it("enforces member deck-only access and committee all-kind access, writing no audit entry on refusal", async () => {
    const world = await createTestWorld("doc-rbac");
    const { actor: member } = await createTestUser(
      world.network.id,
      "faith@example.org",
      "member"
    );
    const { actor: committeeMember } = await createTestUser(
      world.network.id,
      "ruth@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );
    const { actor: portfolio } = await createTestUser(
      world.network.id,
      "aquafresh@example.org",
      "portfolio_company"
    );

    const visibleDeal = await createTestDeal(
      world.network.id,
      world.visibleFolder.id,
      "VisibleDocDeal"
    );
    const deck = await createTestDocument(
      world.network.id,
      visibleDeal.id,
      "deck",
      "deck.pdf"
    );
    const financials = await createTestDocument(
      world.network.id,
      visibleDeal.id,
      "financials",
      "financials.pdf"
    );

    // Member can open deck, cannot open financials
    expect(await openDealDocument(member, deck.id)).not.toBeNull();
    expect(await openDealDocument(member, financials.id)).toBeNull();

    // Viewer page access check also enforces deck-only for ordinary members
    const memberViewerDeck = await getDealDocumentForViewer(
      member,
      visibleDeal.id,
      deck.id
    );
    expect(memberViewerDeck).not.toBeNull();
    expect(memberViewerDeck!.document.id).toBe(deck.id);
    expect(
      await getDealDocumentForViewer(member, visibleDeal.id, financials.id)
    ).toBeNull();

    // Portfolio user cannot open either
    expect(await openDealDocument(portfolio, deck.id)).toBeNull();

    // No audit entries for financials from member
    const refusedLogs = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityId, financials.id),
          eq(auditLogs.actorId, member.id)
        )
      );
    expect(refusedLogs).toHaveLength(0);

    // Committee member can open financials after declaring no conflict
    expect(await openDealDocument(committeeMember, financials.id)).toBeNull();
    await createTestReview(visibleDeal, world.pipeline.id, [committeeMember]);
    expect(await openDealDocument(committeeMember, financials.id)).not.toBeNull();
  });

  it("returns null (404) for portfolio report documents and writes no audit entry", async () => {
    const world = await createTestWorld("doc-report-404");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );

    const [company] = await db
      .insert(portfolioCompanies)
      .values({
        networkId: world.network.id,
        name: "PortfolioCo",
        sector: "Agritech",
        instrument: "Equity",
        amount: "50000.00",
        currency: "USD",
        investedOn: "2025-03-01",
      })
      .returning();

    const [report] = await db
      .insert(reports)
      .values({
        networkId: world.network.id,
        portfolioCompanyId: company.id,
        periodLabel: "Q1 2026",
        periodEnd: "2026-03-31",
        dueOn: "2026-04-30",
      })
      .returning();

    const [reportDoc] = await db
      .insert(documents)
      .values({
        networkId: world.network.id,
        reportId: report.id,
        kind: "report",
        storageKey: "test/q1-report.pdf",
        fileName: "q1-report.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
      })
      .returning();

    expect(await openDealDocument(admin, reportDoc.id)).toBeNull();

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, reportDoc.id));
    expect(logs).toHaveLength(0);
  });

  it("throws and returns no signed URL when writing the audit log fails", async () => {
    const world = await createTestWorld("doc-audit-fail");
    const { actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "AuditFailDeal"
    );
    const deck = await createTestDocument(
      world.network.id,
      deal.id,
      "deck",
      "deck.pdf"
    );

    const auditSpy = vi
      .spyOn(auditModule, "writeAuditLog")
      .mockRejectedValueOnce(new Error("audit write failed"));
    const signSpy = vi.spyOn(s3Module, "getSignedDownloadUrl");

    try {
      await expect(openDealDocument(analyst, deck.id)).rejects.toThrow(
        "audit write failed"
      );
      expect(signSpy).not.toHaveBeenCalled();
    } finally {
      auditSpy.mockRestore();
      signSpy.mockRestore();
    }
  });
});
