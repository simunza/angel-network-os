import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import {
  auditLogs,
  committeeReviews,
  deals,
  messages,
  notes,
} from "@/db/schema";
import * as auditModule from "@/lib/audit";
import * as sessionModule from "@/lib/auth/session";
import { loadDealAccess } from "@/lib/deals/access";
import {
  addNote,
  assignDeal,
  DealActionError,
  moveDeal,
} from "@/lib/deals/actions";
import { listDealNotes, listDealTimeline } from "@/lib/deals/timeline";
import { ForbiddenError } from "@/lib/permissions";
import {
  addNoteAction,
  assignDealAction,
  moveDealAction,
} from "@/app/deals/actions";
import {
  createTestDeal,
  createTestFolder,
  createTestUser,
  createTestWorld,
} from "./helpers";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const NOBODY = "00000000-0000-4000-8000-000000000000";

describe("deal actions (assign, notes, move/reject, timeline)", () => {
  it("refuses another network's deal, folder, and assignee in every action", async () => {
    const worldA = await createTestWorld("act-iso-a");
    const worldB = await createTestWorld("act-iso-b");

    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin-a@example.org",
      "admin"
    );
    const { userId: analystBId } = await createTestUser(
      worldB.network.id,
      "analyst-b@example.org",
      "analyst"
    );

    const dealA = await createTestDeal(
      worldA.network.id,
      worldA.inbox.id,
      "DealA"
    );
    const dealB = await createTestDeal(
      worldB.network.id,
      worldB.inbox.id,
      "DealB"
    );

    // Foreign deal
    await expect(
      assignDeal(adminA, { dealId: dealB.id, assigneeId: null })
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      addNote(adminA, { dealId: dealB.id, body: "Cross-network note" })
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      moveDeal(adminA, {
        dealId: dealB.id,
        fromFolderId: worldB.inbox.id,
        toFolderId: worldA.workingFolder.id,
      })
    ).rejects.toMatchObject({ code: "not_found" });

    // Foreign assignee on own deal
    await expect(
      assignDeal(adminA, { dealId: dealA.id, assigneeId: analystBId })
    ).rejects.toMatchObject({ code: "invalid_assignee" });

    // Foreign target folder on own deal
    await expect(
      moveDeal(adminA, {
        dealId: dealA.id,
        fromFolderId: worldA.inbox.id,
        toFolderId: worldB.workingFolder.id,
      })
    ).rejects.toMatchObject({ code: "invalid_folder" });
  });

  it("enforces role permissions for assign, move, and note read vs add", async () => {
    const world = await createTestWorld("act-rbac");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const { userId: analystId, actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const { userId: disabledAnalystId } = await createTestUser(
      world.network.id,
      "disabled-analyst@example.org",
      "analyst",
      { status: "disabled" }
    );
    const { userId: memberId, actor: member } = await createTestUser(
      world.network.id,
      "member@example.org",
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
      "portfolio@example.org",
      "portfolio_company"
    );

    const deal = await createTestDeal(
      world.network.id,
      world.committeeFolder.id,
      "CommitteeTarget"
    );
    // Record a committee review so committeeMember keeps read-only history after move
    await db.insert(committeeReviews).values({
      networkId: world.network.id,
      dealId: deal.id,
      committeeId: world.pipeline.id,
      status: "decided",
      outcome: "proceed",
      folderId: world.committeeFolder.id,
      scorecardCriteria: [],
    });

    // Assign: admin only, and only to active/invited admin or analyst
    await expect(
      assignDeal(analyst, { dealId: deal.id, assigneeId: analystId })
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      assignDeal(committeeMember, { dealId: deal.id, assigneeId: analystId })
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      assignDeal(admin, { dealId: deal.id, assigneeId: memberId })
    ).rejects.toMatchObject({ code: "invalid_assignee" });
    await expect(
      assignDeal(admin, { dealId: deal.id, assigneeId: disabledAnalystId })
    ).rejects.toMatchObject({ code: "invalid_assignee" });

    await assignDeal(admin, { dealId: deal.id, assigneeId: analystId });

    // Move: staff only
    await expect(
      moveDeal(committeeMember, {
        dealId: deal.id,
        fromFolderId: world.committeeFolder.id,
        toFolderId: world.workingFolder.id,
      })
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      moveDeal(member, {
        dealId: deal.id,
        fromFolderId: world.committeeFolder.id,
        toFolderId: world.workingFolder.id,
      })
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      moveDeal(portfolio, {
        dealId: deal.id,
        fromFolderId: world.committeeFolder.id,
        toFolderId: world.workingFolder.id,
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Notes: committee member can add while deal is in their committee's current folder
    const noteBody = "Confidential committee note line 1\nline 2";
    const created = await addNote(committeeMember, {
      dealId: deal.id,
      body: noteBody,
    });
    expect(created.folderId).toBe(world.committeeFolder.id);

    // Ordinary member & portfolio cannot see this deal, so addNote answers not_found (doesn't reveal existence)
    await expect(
      addNote(member, { dealId: deal.id, body: "Not allowed" })
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      addNote(portfolio, { dealId: deal.id, body: "Not allowed" })
    ).rejects.toMatchObject({ code: "not_found" });

    // Ordinary member CAN see a visible deal, so addNote answers ForbiddenError (not not_found)
    const visibleDeal = await createTestDeal(
      world.network.id,
      world.visibleFolder.id,
      "VisibleOnlyDeal"
    );
    await expect(
      addNote(member, { dealId: visibleDeal.id, body: "Cannot add note" })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Move deal out of committee folder to working folder
    await moveDeal(analyst, {
      dealId: deal.id,
      fromFolderId: world.committeeFolder.id,
      toFolderId: world.workingFolder.id,
    });

    // After move, committee member can STILL read notes, but can NO LONGER add notes
    const accessAfterMove = await loadDealAccess(world.network.id, deal.id, NOBODY);
    expect(accessAfterMove).not.toBeNull();
    const visibleNotes = await listDealNotes(
      committeeMember,
      deal.id,
      accessAfterMove!.resource
    );
    expect(visibleNotes).toHaveLength(1);
    expect(visibleNotes[0].body).toBe(noteBody);

    await expect(
      addNote(committeeMember, { dealId: deal.id, body: "Too late" })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Audit metadata for note_added must NEVER include note text
    const noteAudits = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.networkId, world.network.id),
          eq(auditLogs.action, "deal.note_added"),
          eq(auditLogs.entityId, created.noteId)
        )
      );
    expect(noteAudits).toHaveLength(1);
    expect(JSON.stringify(noteAudits[0].metadata)).not.toContain("Confidential");
  });

  it("enforces rejection reasons, clears rejection_reason and rejected_at on move out, and refuses same-folder moves", async () => {
    const world = await createTestWorld("act-reject");
    const rejectedFolder = await createTestFolder(
      world.network.id,
      "Rejected",
      "rejected",
      { position: 4 }
    );
    const { actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "RejectMeCo"
    );

    // Same-folder move refused
    await expect(
      moveDeal(analyst, {
        dealId: deal.id,
        fromFolderId: world.inbox.id,
        toFolderId: world.inbox.id,
      })
    ).rejects.toMatchObject({ code: "same_folder" });

    // Reject without reason fails and changes nothing
    await expect(
      moveDeal(analyst, {
        dealId: deal.id,
        fromFolderId: world.inbox.id,
        toFolderId: rejectedFolder.id,
      })
    ).rejects.toMatchObject({ code: "reason_required" });

    // Reject with reason not in settings fails
    await expect(
      moveDeal(analyst, {
        dealId: deal.id,
        fromFolderId: world.inbox.id,
        toFolderId: rejectedFolder.id,
        rejectionReason: "Made up reason",
      })
    ).rejects.toMatchObject({ code: "invalid_reason" });

    // Non-rejected target with reason fails
    await expect(
      moveDeal(analyst, {
        dealId: deal.id,
        fromFolderId: world.inbox.id,
        toFolderId: world.workingFolder.id,
        rejectionReason: "Too early",
      })
    ).rejects.toMatchObject({ code: "reason_not_allowed" });

    // Reject with valid reason sets both rejectionReason and rejectedAt
    await moveDeal(analyst, {
      dealId: deal.id,
      fromFolderId: world.inbox.id,
      toFolderId: rejectedFolder.id,
      rejectionReason: "Too early",
    });

    const [afterReject] = await db
      .select()
      .from(deals)
      .where(eq(deals.id, deal.id));
    expect(afterReject.folderId).toBe(rejectedFolder.id);
    expect(afterReject.rejectionReason).toBe("Too early");
    expect(afterReject.rejectedAt).toBeInstanceOf(Date);

    // Moving out of Rejected clears BOTH rejectionReason and rejectedAt
    await moveDeal(analyst, {
      dealId: deal.id,
      fromFolderId: rejectedFolder.id,
      toFolderId: world.workingFolder.id,
    });

    const [afterReopen] = await db
      .select()
      .from(deals)
      .where(eq(deals.id, deal.id));
    expect(afterReopen.folderId).toBe(world.workingFolder.id);
    expect(afterReopen.rejectionReason).toBeNull();
    expect(afterReopen.rejectedAt).toBeNull();

    // Moving into a committee folder does NOT create committee_reviews rows
    await moveDeal(analyst, {
      dealId: deal.id,
      fromFolderId: world.workingFolder.id,
      toFolderId: world.committeeFolder.id,
    });
    const reviews = await db
      .select()
      .from(committeeReviews)
      .where(eq(committeeReviews.dealId, deal.id));
    expect(reviews).toHaveLength(0);
  });

  it("handles two concurrent moves from the same starting folder with one success and one conflict refusal", async () => {
    const world = await createTestWorld("act-race");
    const { actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "RaceCo"
    );

    const results = await Promise.allSettled([
      moveDeal(analyst, {
        dealId: deal.id,
        fromFolderId: world.inbox.id,
        toFolderId: world.workingFolder.id,
      }),
      moveDeal(analyst, {
        dealId: deal.id,
        fromFolderId: world.inbox.id,
        toFolderId: world.committeeFolder.id,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    if (rejected[0].status === "rejected") {
      expect(rejected[0].reason).toBeInstanceOf(DealActionError);
      expect((rejected[0].reason as DealActionError).code).toBe("conflict");
    }
  });

  it("rolls back the deal change or note if writing the audit log fails", async () => {
    const world = await createTestWorld("act-atomic");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const { userId: analystId } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "AtomicCo"
    );

    const spy = vi
      .spyOn(auditModule, "writeAuditLog")
      .mockRejectedValue(new Error("audit boom"));

    try {
      await expect(
        moveDeal(admin, {
          dealId: deal.id,
          fromFolderId: world.inbox.id,
          toFolderId: world.workingFolder.id,
        })
      ).rejects.toThrow("audit boom");

      await expect(
        assignDeal(admin, { dealId: deal.id, assigneeId: analystId })
      ).rejects.toThrow("audit boom");

      await expect(
        addNote(admin, { dealId: deal.id, body: "Should roll back" })
      ).rejects.toThrow("audit boom");
    } finally {
      spy.mockRestore();
    }

    const [unchanged] = await db
      .select()
      .from(deals)
      .where(eq(deals.id, deal.id));
    expect(unchanged.folderId).toBe(world.inbox.id);
    expect(unchanged.assignedTo).toBeNull();

    const savedNotes = await db
      .select()
      .from(notes)
      .where(eq(notes.dealId, deal.id));
    expect(savedNotes).toHaveLength(0);
  });

  it("builds a staff-only timeline scoped by network_id with audit events and messages", async () => {
    const world = await createTestWorld("act-timeline");
    const { actor: admin } = await createTestUser(
      world.network.id,
      "admin@example.org",
      "admin"
    );
    const { userId: analystId, actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const { actor: committeeMember } = await createTestUser(
      world.network.id,
      "ruth@example.org",
      "member",
      { committeeIds: [world.pipeline.id] }
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "TimelineCo"
    );

    await db.insert(auditLogs).values({
      networkId: world.network.id,
      actorId: null,
      action: "deal.submitted",
      entityType: "deal",
      entityId: deal.id,
      metadata: {},
    });
    await db.insert(messages).values({
      networkId: world.network.id,
      dealId: deal.id,
      templateKey: "application_received",
      toEmail: "timelineco@example.org",
      subject: "We received your application",
      body: "Body text",
      sentBy: null,
      status: "sent",
    });

    await assignDeal(admin, { dealId: deal.id, assigneeId: analystId });
    await moveDeal(analyst, {
      dealId: deal.id,
      fromFolderId: world.inbox.id,
      toFolderId: world.workingFolder.id,
    });

    const staffTimeline = await listDealTimeline(analyst, deal.id);
    expect(staffTimeline.map((e) => e.kind)).toEqual(
      expect.arrayContaining(["submitted", "email", "assigned", "moved"])
    );
    const submitted = staffTimeline.find((e) => e.kind === "submitted");
    expect(submitted?.actorLabel).toBe("Founder");
    const email = staffTimeline.find((e) => e.kind === "email");
    expect(email?.actorLabel).toBe("Automatic");
    if (email?.kind === "email") {
      expect(email.status).toBe("sent");
    }

    // Non-staff never see timeline
    expect(await listDealTimeline(committeeMember, deal.id)).toEqual([]);
  });

  it("enforces server-action permissions and never logs note text, emails, or raw DB errors", async () => {
    const world = await createTestWorld("act-server-action");
    const { userId: analystId, actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "ActionCheckCo"
    );

    const sessionSpy = vi
      .spyOn(sessionModule, "getCurrentSession")
      .mockResolvedValue({
        sessionId: "test-session",
        actor: analyst,
        user: {
          id: analystId,
          email: "analyst@example.org",
          name: "Test Analyst",
          role: "analyst",
        },
        network: {
          id: world.network.id,
          name: world.network.name,
          slug: world.network.slug,
        },
      });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      // Calling assignDealAction directly as analyst is refused
      const assignFd = new FormData();
      assignFd.set("dealId", deal.id);
      assignFd.set("assigneeId", analystId);
      const assignRes = await assignDealAction(null, assignFd);
      expect(assignRes.ok).toBe(false);

      // Calling moveDealAction with malformed ID returns folder error, not note error
      const badMoveFd = new FormData();
      badMoveFd.set("dealId", deal.id);
      badMoveFd.set("fromFolderId", "not-a-uuid");
      badMoveFd.set("toFolderId", "also-bad");
      const badMoveRes = await moveDealAction(null, badMoveFd);
      expect(badMoveRes.ok).toBe(false);
      expect(badMoveRes.code).toBe("invalid_folder");
      expect(badMoveRes.error).toBe("Choose a valid folder.");

      // Unexpected DB error containing PII/note text never reaches server log or client response
      const auditSpy = vi
        .spyOn(auditModule, "writeAuditLog")
        .mockRejectedValueOnce(
          new Error(
            "raw postgres error leaking founder@example.org and TOP_SECRET_NOTE_TEXT"
          )
        );
      try {
        const noteFd = new FormData();
        noteFd.set("dealId", deal.id);
        noteFd.set("body", "TOP_SECRET_NOTE_TEXT");
        const noteRes = await addNoteAction(null, noteFd);
        expect(noteRes.ok).toBe(false);
        expect(noteRes.error).not.toContain("raw postgres error");
        expect(noteRes.error).not.toContain("founder@example.org");
        expect(noteRes.error).not.toContain("TOP_SECRET_NOTE_TEXT");

        const logged = errorSpy.mock.calls.flat().map(String).join(" ");
        expect(logged).not.toContain("raw postgres error");
        expect(logged).not.toContain("founder@example.org");
        expect(logged).not.toContain("TOP_SECRET_NOTE_TEXT");
      } finally {
        auditSpy.mockRestore();
      }
    } finally {
      sessionSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("normalizes CRLF line breaks to LF before counting the 5,000-character note limit", async () => {
    const world = await createTestWorld("act-crlf");
    const { actor: analyst } = await createTestUser(
      world.network.id,
      "analyst@example.org",
      "analyst"
    );
    const deal = await createTestDeal(
      world.network.id,
      world.inbox.id,
      "CrlfDeal"
    );

    // 4995 + "\r\n\r\n" (2 normalized chars) + "xyz" (3) = 5000 normalized chars (5002 raw chars)
    const exact5000 = `${"a".repeat(4995)}\r\n\r\nxyz`;
    const created = await addNote(analyst, { dealId: deal.id, body: exact5000 });

    const [saved] = await db
      .select({ body: notes.body })
      .from(notes)
      .where(eq(notes.id, created.noteId));
    expect(saved.body).toHaveLength(5000);
    expect(saved.body).not.toContain("\r");

    // 5001 normalized chars is refused
    const tooLong = `${"a".repeat(4996)}\r\n\r\nxyz`;
    await expect(
      addNote(analyst, { dealId: deal.id, body: tooLong })
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("scopes listDealTimeline and listDealNotes strictly by network_id and deal_id", async () => {
    const worldA = await createTestWorld("act-scope-a");
    const worldB = await createTestWorld("act-scope-b");

    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin-a@example.org",
      "admin"
    );

    const dealA1 = await createTestDeal(
      worldA.network.id,
      worldA.inbox.id,
      "DealA1"
    );
    const dealA2 = await createTestDeal(
      worldA.network.id,
      worldA.inbox.id,
      "DealA2"
    );

    // Same deal ID (dealA1.id) rows inserted under worldB's networkId must NOT leak into worldA's timeline
    await db.insert(auditLogs).values({
      networkId: worldB.network.id,
      actorId: null,
      action: "deal.submitted",
      entityType: "deal",
      entityId: dealA1.id,
      metadata: {},
    });
    await db.insert(messages).values({
      networkId: worldB.network.id,
      dealId: dealA1.id,
      templateKey: "application_received",
      toEmail: "foreign@example.org",
      subject: "FOREIGN_NETWORK_EMAIL",
      body: "Body",
      sentBy: null,
      status: "sent",
    });

    // Separate audit, message, and note on dealA2 in the same network must NOT leak into dealA1
    await db.insert(auditLogs).values({
      networkId: worldA.network.id,
      actorId: null,
      action: "deal.moved",
      entityType: "deal",
      entityId: dealA2.id,
      metadata: {
        fromFolderName: "Inbox",
        toFolderName: "DEAL_A2_FOLDER",
      },
    });
    await db.insert(messages).values({
      networkId: worldA.network.id,
      dealId: dealA2.id,
      templateKey: "application_received",
      toEmail: "deala2@example.org",
      subject: "DEAL_A2_EMAIL",
      body: "Body",
      sentBy: null,
      status: "sent",
    });

    // Own entries on dealA1
    await db.insert(messages).values({
      networkId: worldA.network.id,
      dealId: dealA1.id,
      templateKey: "application_received",
      toEmail: "deala1@example.org",
      subject: "DEAL_A1_EMAIL",
      body: "Body",
      sentBy: null,
      status: "sent",
    });

    await addNote(adminA, { dealId: dealA1.id, body: "NOTE_ON_DEAL_A1" });
    await addNote(adminA, { dealId: dealA2.id, body: "NOTE_ON_DEAL_A2" });

    // Timeline for dealA1: ONLY DEAL_A1_EMAIL (no worldB audit/message, no dealA2 audit/message)
    const timelineA1 = await listDealTimeline(adminA, dealA1.id);
    expect(timelineA1).toHaveLength(1);
    expect(timelineA1[0].kind).toBe("email");
    if (timelineA1[0].kind === "email") {
      expect(timelineA1[0].subject).toBe("DEAL_A1_EMAIL");
    }

    // Timeline for dealA2: ONLY dealA2's moved + email entries
    const timelineA2 = await listDealTimeline(adminA, dealA2.id);
    expect(timelineA2).toHaveLength(2);
    expect(timelineA2.map((e) => e.kind).sort()).toEqual(["email", "moved"]);

    // Notes for dealA1 and dealA2 never cross over
    const accessA1 = await loadDealAccess(worldA.network.id, dealA1.id, NOBODY);
    const accessA2 = await loadDealAccess(worldA.network.id, dealA2.id, NOBODY);
    const notesA1 = await listDealNotes(adminA, dealA1.id, accessA1!.resource);
    const notesA2 = await listDealNotes(adminA, dealA2.id, accessA2!.resource);
    expect(notesA1.map((n) => n.body)).toEqual(["NOTE_ON_DEAL_A1"]);
    expect(notesA2.map((n) => n.body)).toEqual(["NOTE_ON_DEAL_A2"]);
  });
});
