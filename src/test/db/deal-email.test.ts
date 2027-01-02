import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { auditLogs, emailTemplates, messages } from "@/db/schema";
import { sendDealEmailAction } from "@/app/deals/actions";
import * as sessionModule from "@/lib/auth/session";
import {
  DealEmailError,
  prepareDealEmail,
  sendDealEmail,
} from "@/lib/deals/email";
import * as sendModule from "@/lib/email/send";
import { ForbiddenError } from "@/lib/permissions";
import {
  createTestDeal,
  createTestFolder,
  createTestUser,
  createTestWorld,
} from "./helpers";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("prepareDealEmail and sendDealEmail", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses another network's deal, non-staff roles, analyst sending invested, and templates outside the allowed table", async () => {
    const worldA = await createTestWorld("email-iso-a");
    const worldB = await createTestWorld("email-iso-b");

    const investedFolderA = await createTestFolder(
      worldA.network.id,
      "Invested",
      "invested",
      { position: 5 }
    );
    const { actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin-a@example.org",
      "admin"
    );
    const { actor: analystA } = await createTestUser(
      worldA.network.id,
      "analyst-a@example.org",
      "analyst"
    );
    const { actor: memberA } = await createTestUser(
      worldA.network.id,
      "member-a@example.org",
      "member"
    );

    const dealA = await createTestDeal(
      worldA.network.id,
      investedFolderA.id,
      "InvestedCo"
    );
    const dealB = await createTestDeal(
      worldB.network.id,
      worldB.inbox.id,
      "ForeignEmailCo"
    );

    const sendSpy = vi
      .spyOn(sendModule, "sendTransactionalEmail")
      .mockResolvedValue({ delivered: true, provider: "smtp", messageId: "msg-1" });

    // Cross-network deal refused
    await expect(
      prepareDealEmail(adminA, {
        dealId: dealB.id,
        templateKey: "shortlisted",
      })
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealB.id,
        templateKey: "shortlisted",
        subject: "Update",
        body: "Hello founder",
      })
    ).rejects.toMatchObject({ code: "not_found" });

    // Non-staff refused
    await expect(
      sendDealEmail(memberA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "shortlisted",
        subject: "Update",
        body: "Hello founder",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Analyst cannot send invested
    await expect(
      prepareDealEmail(analystA, {
        dealId: dealA.id,
        templateKey: "invested",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      sendDealEmail(analystA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "invested",
        subject: "Welcome",
        body: "Welcome to the portfolio",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Template outside table refused
    await expect(
      prepareDealEmail(adminA, {
        dealId: dealA.id,
        templateKey: "application_received",
      })
    ).rejects.toMatchObject({ code: "invalid_template" });
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "application_received",
        subject: "Update",
        body: "Body",
      })
    ).rejects.toMatchObject({ code: "invalid_template" });

    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("enforces folder-type rules, rejects line breaks in subject and '{{' placeholders, and fills template variables", async () => {
    const world = await createTestWorld("email-rules");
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

    await db.insert(emailTemplates).values([
      {
        networkId: world.network.id,
        key: "shortlisted",
        locale: "en",
        subject: "{{company_name}} shortlisted by {{network_name}}",
        body: "Hi {{founder_name}}, {{company_name}} moved forward.",
      },
      {
        networkId: world.network.id,
        key: "rejected",
        locale: "en",
        subject: "Update on {{company_name}}",
        body: "Hi {{founder_name}}, reason: {{reason}}",
      },
    ]);

    const screeningDeal = await createTestDeal(
      world.network.id,
      world.workingFolder.id,
      "ScreeningCo"
    );
    const rejectedDeal = await createTestDeal(
      world.network.id,
      rejectedFolder.id,
      "RejectedCo"
    );

    // rejected refused for a deal in Screening
    await expect(
      prepareDealEmail(analyst, {
        dealId: screeningDeal.id,
        templateKey: "rejected",
      })
    ).rejects.toMatchObject({ code: "invalid_folder_for_template" });
    await expect(
      sendDealEmail(analyst, {
        messageId: crypto.randomUUID(),
        dealId: screeningDeal.id,
        templateKey: "rejected",
        subject: "Update",
        body: "Sorry",
      })
    ).rejects.toMatchObject({ code: "invalid_folder_for_template" });

    // shortlisted refused for a deal in Rejected
    await expect(
      sendDealEmail(analyst, {
        messageId: crypto.randomUUID(),
        dealId: rejectedDeal.id,
        templateKey: "shortlisted",
        subject: "Update",
        body: "Great news",
      })
    ).rejects.toMatchObject({ code: "invalid_folder_for_template" });

    // prepareDealEmail renders variables cleanly
    const prepared = await prepareDealEmail(analyst, {
      dealId: screeningDeal.id,
      templateKey: "shortlisted",
    });
    expect(prepared.toEmail).toBe("screeningco@example.org");
    expect(prepared.subject).toBe(
      `ScreeningCo shortlisted by ${world.network.name}`
    );
    expect(prepared.body).toBe(
      "Hi Founder Person, ScreeningCo moved forward."
    );

    // Subject with line break refused
    await expect(
      sendDealEmail(analyst, {
        messageId: crypto.randomUUID(),
        dealId: screeningDeal.id,
        templateKey: "shortlisted",
        subject: "Line 1\nLine 2",
        body: "Valid body",
      })
    ).rejects.toMatchObject({ code: "invalid_subject" });

    // Unfilled {{ placeholder refused in subject and body
    await expect(
      sendDealEmail(analyst, {
        messageId: crypto.randomUUID(),
        dealId: screeningDeal.id,
        templateKey: "shortlisted",
        subject: "Hi {{company_name}}",
        body: "Valid body",
      })
    ).rejects.toMatchObject({ code: "unfilled_placeholder" });
    await expect(
      sendDealEmail(analyst, {
        messageId: crypto.randomUUID(),
        dealId: screeningDeal.id,
        templateKey: "shortlisted",
        subject: "Valid subject",
        body: "Hello {{founder_name}}",
      })
    ).rejects.toMatchObject({ code: "unfilled_placeholder" });
  });

  it("sends once for duplicate or concurrent messageId, refuses foreign messageId, uses deal recipient, saves failed status, and logs no PII in audit metadata", async () => {
    const worldA = await createTestWorld("email-send-a");
    const worldB = await createTestWorld("email-send-b");

    const { actor: analystA } = await createTestUser(
      worldA.network.id,
      "analyst-a@example.org",
      "analyst"
    );
    const { actor: analystB } = await createTestUser(
      worldB.network.id,
      "analyst-b@example.org",
      "analyst"
    );

    const dealA1 = await createTestDeal(
      worldA.network.id,
      worldA.workingFolder.id,
      "RealRecipientCo"
    );
    const dealA2 = await createTestDeal(
      worldA.network.id,
      worldA.workingFolder.id,
      "SecondDealCo"
    );
    const dealB = await createTestDeal(
      worldB.network.id,
      worldB.workingFolder.id,
      "OtherNetCo"
    );

    const sendSpy = vi
      .spyOn(sendModule, "sendTransactionalEmail")
      .mockResolvedValue({
        delivered: true,
        provider: "smtp",
        messageId: "provider-123",
      });

    const messageId = crypto.randomUUID();

    // Concurrent calls with the same messageId send ONLY ONCE
    const [r1, r2] = await Promise.all([
      sendDealEmail(analystA, {
        messageId,
        dealId: dealA1.id,
        templateKey: "shortlisted",
        subject: "SECRET_SUBJECT_TEXT",
        body: "SECRET_BODY_TEXT",
      }),
      sendDealEmail(analystA, {
        messageId,
        dealId: dealA1.id,
        templateKey: "shortlisted",
        subject: "SECRET_SUBJECT_TEXT",
        body: "SECRET_BODY_TEXT",
      }),
    ]);

    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith({
      toEmail: "realrecipientco@example.org",
      subject: "SECRET_SUBJECT_TEXT",
      text: "SECRET_BODY_TEXT",
    });
    expect([r1.duplicate, r2.duplicate].sort()).toEqual([false, true]);

    // Audit metadata contains NO email address, subject, or body
    const audits = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.networkId, worldA.network.id),
          eq(auditLogs.entityId, messageId)
        )
      );
    expect(audits).toHaveLength(1);
    const auditJson = JSON.stringify(audits[0].metadata);
    expect(auditJson).not.toContain("realrecipientco@example.org");
    expect(auditJson).not.toContain("SECRET_SUBJECT_TEXT");
    expect(auditJson).not.toContain("SECRET_BODY_TEXT");

    // Reusing messageId on another deal in same network OR another network is refused
    await expect(
      sendDealEmail(analystA, {
        messageId,
        dealId: dealA2.id,
        templateKey: "shortlisted",
        subject: "Update",
        body: "Body",
      })
    ).rejects.toBeInstanceOf(DealEmailError);
    await expect(
      sendDealEmail(analystB, {
        messageId,
        dealId: dealB.id,
        templateKey: "shortlisted",
        subject: "Update",
        body: "Body",
      })
    ).rejects.toMatchObject({ code: "invalid_message_id" });

    // Failed delivery saves row as failed and returns delivered: false
    sendSpy.mockResolvedValueOnce({ delivered: false, reason: "provider_error" });
    const failedMessageId = crypto.randomUUID();
    const failResult = await sendDealEmail(analystA, {
      messageId: failedMessageId,
      dealId: dealA1.id,
      templateKey: "more_information",
      subject: "Need info",
      body: "Please share updated numbers.",
    });
    expect(failResult.delivered).toBe(false);
    expect(failResult.status).toBe("failed");

    const [failedRow] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, failedMessageId));
    expect(failedRow.status).toBe("failed");
    expect(failedRow.toEmail).toBe("realrecipientco@example.org");
  });

  it("validates subject and body length limits, invested folder rule for admins, template network scoping, and queued duplicates", async () => {
    const worldA = await createTestWorld("email-edge-a");
    const worldB = await createTestWorld("email-edge-b");

    const { userId: adminAId, actor: adminA } = await createTestUser(
      worldA.network.id,
      "admin-edge-a@example.org",
      "admin"
    );

    const dealA = await createTestDeal(
      worldA.network.id,
      worldA.workingFolder.id,
      "EdgeCo"
    );

    // Same template key in two networks with different text
    await db.insert(emailTemplates).values([
      {
        networkId: worldB.network.id,
        key: "shortlisted",
        locale: "en",
        subject: "NETWORK_B_SUBJECT",
        body: "NETWORK_B_BODY",
      },
      {
        networkId: worldA.network.id,
        key: "shortlisted",
        locale: "en",
        subject: "NETWORK_A_SUBJECT {{company_name}}",
        body: "NETWORK_A_BODY {{founder_name}}",
      },
    ]);

    const prepared = await prepareDealEmail(adminA, {
      dealId: dealA.id,
      templateKey: "shortlisted",
    });
    expect(prepared.subject).toBe("NETWORK_A_SUBJECT EdgeCo");
    expect(prepared.body).toBe("NETWORK_A_BODY Founder Person");

    // Admin cannot send invested when deal is not in an invested folder
    await expect(
      prepareDealEmail(adminA, {
        dealId: dealA.id,
        templateKey: "invested",
      })
    ).rejects.toMatchObject({ code: "invalid_folder_for_template" });
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "invested",
        subject: "Invested",
        body: "Welcome",
      })
    ).rejects.toMatchObject({ code: "invalid_folder_for_template" });

    // Subject empty / whitespace and > 200 chars refused
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "shortlisted",
        subject: "   ",
        body: "Valid body",
      })
    ).rejects.toMatchObject({ code: "invalid_subject" });
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "shortlisted",
        subject: "a".repeat(201),
        body: "Valid body",
      })
    ).rejects.toMatchObject({ code: "invalid_subject" });

    // Body empty / whitespace and > 10,000 chars refused
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "shortlisted",
        subject: "Valid subject",
        body: "   ",
      })
    ).rejects.toMatchObject({ code: "invalid_body" });
    await expect(
      sendDealEmail(adminA, {
        messageId: crypto.randomUUID(),
        dealId: dealA.id,
        templateKey: "shortlisted",
        subject: "Valid subject",
        body: "b".repeat(10001),
      })
    ).rejects.toMatchObject({ code: "invalid_body" });

    // Repeating a messageId whose existing row is still queued sends nothing and reports queued
    const queuedMessageId = crypto.randomUUID();
    await db.insert(messages).values({
      id: queuedMessageId,
      networkId: worldA.network.id,
      dealId: dealA.id,
      templateKey: "shortlisted",
      toEmail: dealA.founderEmail,
      subject: "Already queued",
      body: "Already queued body",
      sentBy: adminAId,
      status: "queued",
    });

    const sendSpy = vi.spyOn(sendModule, "sendTransactionalEmail");
    const repeatRes = await sendDealEmail(adminA, {
      messageId: queuedMessageId,
      dealId: dealA.id,
      templateKey: "shortlisted",
      subject: "Already queued",
      body: "Already queued body",
    });
    expect(sendSpy).not.toHaveBeenCalled();
    expect(repeatRes).toEqual({
      delivered: false,
      duplicate: true,
      status: "queued",
    });

    // Server action reports queued separately with the mayHaveBeenSent message
    const sessionSpy = vi
      .spyOn(sessionModule, "getCurrentSession")
      .mockResolvedValue({
        sessionId: "test-session",
        actor: adminA,
        user: {
          id: adminAId,
          email: "admin-edge-a@example.org",
          name: "Admin A",
          role: "admin",
        },
        network: {
          id: worldA.network.id,
          name: worldA.network.name,
          slug: worldA.network.slug,
        },
      });
    try {
      const fd = new FormData();
      fd.set("messageId", queuedMessageId);
      fd.set("dealId", dealA.id);
      fd.set("templateKey", "shortlisted");
      fd.set("subject", "Already queued");
      fd.set("body", "Already queued body");
      const actionRes = await sendDealEmailAction(null, fd);
      expect(actionRes.ok).toBe(false);
      expect(actionRes.status).toBe("queued");
      expect(actionRes.error).toBe(
        "This email may already have been sent. Check the timeline before sending it again."
      );
      expect(sendSpy).not.toHaveBeenCalled();
    } finally {
      sessionSpy.mockRestore();
    }
  });
});
