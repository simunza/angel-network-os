import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { sendTransactionalEmail } from "@/lib/email/send";

/**
 * Sends one queued message and records the outcome, both scoped by network.
 * Never throws for the caller: a saved application must not turn into an
 * error response because the email step failed.
 */
export async function deliverMessage(params: {
  networkId: string;
  messageId: string;
  actorId: string | null;
}): Promise<{ delivered: boolean }> {
  const [message] = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.id, params.messageId),
        eq(messages.networkId, params.networkId)
      )
    )
    .limit(1);

  if (!message) {
    return { delivered: false };
  }

  const result = await sendTransactionalEmail({
    toEmail: message.toEmail,
    subject: message.subject,
    text: message.body,
  });

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(messages)
        .set({
          status: result.delivered ? "sent" : "failed",
          sentAt: result.delivered ? new Date() : null,
          providerId: result.delivered ? result.messageId : null,
        })
        .where(
          and(
            eq(messages.id, message.id),
            eq(messages.networkId, params.networkId)
          )
        );
      await writeAuditLog(tx, {
        networkId: params.networkId,
        actorId: params.actorId,
        action: result.delivered ? "email.sent" : "email.failed",
        entityType: "message",
        entityId: message.id,
        metadata: {
          dealId: message.dealId,
          templateKey: message.templateKey,
        },
      });
    });
  } catch (err) {
    // The provider already has the message (or we already gave up on it).
    // A failure to record the outcome must not change the founder's result,
    // so leave the row as queued and move on.
    console.error(
      `[deliver] could not record message ${message.id}: ${
        err instanceof Error ? err.name : "Error"
      }`
    );
  }

  return { delivered: result.delivered };
}
