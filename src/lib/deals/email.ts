import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  deals,
  emailTemplates,
  folders,
  messages,
  networks,
  networkSettings,
} from "@/db/schema";
import { deliverMessage } from "@/lib/email/deliver";
import { renderTemplate } from "@/lib/email/templates";
import { authorize, can, type Actor } from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";

const uuidSchema = z.string().uuid();

export const DEAL_EMAIL_TEMPLATES = [
  "shortlisted",
  "invited_to_pitch",
  "more_information",
  "rejected",
  "invested",
] as const;

export type DealEmailTemplateKey = (typeof DEAL_EMAIL_TEMPLATES)[number];

export type FolderType =
  | "inbox"
  | "working"
  | "committee"
  | "invested"
  | "rejected"
  | "on_hold";

export type DealEmailErrorCode =
  | "not_found"
  | "invalid_template"
  | "invalid_folder_for_template"
  | "template_not_found"
  | "invalid_subject"
  | "invalid_body"
  | "unfilled_placeholder"
  | "invalid_message_id";

export class DealEmailError extends Error {
  readonly code: DealEmailErrorCode;

  constructor(code: DealEmailErrorCode, message: string) {
    super(message);
    this.name = "DealEmailError";
    this.code = code;
  }
}

const templateKeySchema = z.enum(DEAL_EMAIL_TEMPLATES);

export function isTemplateAllowedForFolder(
  templateKey: DealEmailTemplateKey,
  folderType: FolderType
): boolean {
  switch (templateKey) {
    case "shortlisted":
    case "invited_to_pitch":
    case "more_information":
      return folderType !== "rejected";
    case "rejected":
      return folderType === "rejected";
    case "invested":
      return folderType === "invested";
  }
}

export function getAllowedEmailTemplates(
  actor: Actor,
  folderType: FolderType
): DealEmailTemplateKey[] {
  return DEAL_EMAIL_TEMPLATES.filter(
    (key) =>
      isTemplateAllowedForFolder(key, folderType) &&
      can(actor, "deal.email", {
        networkId: actor.networkId,
        templateKey: key,
      })
  );
}

export interface PreparedDealEmail {
  toEmail: string;
  templateKey: DealEmailTemplateKey;
  subject: string;
  body: string;
}

export async function prepareDealEmail(
  actor: Actor,
  input: { dealId: string; templateKey: string }
): Promise<PreparedDealEmail> {
  const parsedTemplate = templateKeySchema.safeParse(input.templateKey);
  if (!parsedTemplate.success) {
    throw new DealEmailError("invalid_template", "Invalid email template");
  }
  const templateKey = parsedTemplate.data;

  authorize(actor, "deal.email", {
    networkId: actor.networkId,
    templateKey,
  });

  if (!uuidSchema.safeParse(input.dealId).success) {
    throw new DealEmailError("not_found", "Deal not found");
  }

  const networkId = actor.networkId;

  const [dealRow, networkRow, settingsRow] = await Promise.all([
    db
      .select({
        id: deals.id,
        companyName: deals.companyName,
        founderName: deals.founderName,
        founderEmail: deals.founderEmail,
        rejectionReason: deals.rejectionReason,
        folderType: folders.type,
      })
      .from(deals)
      .innerJoin(
        folders,
        and(eq(deals.folderId, folders.id), eq(folders.networkId, networkId))
      )
      .where(and(eq(deals.networkId, networkId), eq(deals.id, input.dealId)))
      .limit(1),
    db
      .select({ name: networks.name })
      .from(networks)
      .where(eq(networks.id, networkId))
      .limit(1),
    db
      .select({ settings: networkSettings.settings })
      .from(networkSettings)
      .where(eq(networkSettings.networkId, networkId))
      .limit(1),
  ]);

  const deal = dealRow[0];
  if (!deal) {
    throw new DealEmailError("not_found", "Deal not found");
  }

  if (!isTemplateAllowedForFolder(templateKey, deal.folderType)) {
    throw new DealEmailError(
      "invalid_folder_for_template",
      "This template cannot be sent for a deal in this folder"
    );
  }

  const settings = parseNetworkSettings(settingsRow[0]?.settings);
  const locale = settings.identity.defaultLocale;

  const [template] = await db
    .select({
      subject: emailTemplates.subject,
      body: emailTemplates.body,
    })
    .from(emailTemplates)
    .where(
      and(
        eq(emailTemplates.networkId, networkId),
        eq(emailTemplates.key, templateKey),
        eq(emailTemplates.locale, locale)
      )
    )
    .limit(1);

  if (!template) {
    throw new DealEmailError(
      "template_not_found",
      "Email template not configured for this network"
    );
  }

  const variables = {
    company_name: deal.companyName,
    founder_name: deal.founderName,
    network_name: networkRow[0]?.name ?? "",
    reason: deal.rejectionReason ?? "",
  };

  return {
    toEmail: deal.founderEmail,
    templateKey,
    subject: renderTemplate(template.subject, variables),
    body: renderTemplate(template.body, variables),
  };
}

export interface SendDealEmailResult {
  delivered: boolean;
  duplicate: boolean;
  status: "queued" | "sent" | "failed";
}

export async function sendDealEmail(
  actor: Actor,
  input: {
    messageId: string;
    dealId: string;
    templateKey: string;
    subject: string;
    body: string;
  }
): Promise<SendDealEmailResult> {
  const parsedTemplate = templateKeySchema.safeParse(input.templateKey);
  if (!parsedTemplate.success) {
    throw new DealEmailError("invalid_template", "Invalid email template");
  }
  const templateKey = parsedTemplate.data;

  authorize(actor, "deal.email", {
    networkId: actor.networkId,
    templateKey,
  });

  if (!uuidSchema.safeParse(input.messageId).success) {
    throw new DealEmailError("invalid_message_id", "Invalid message ID");
  }
  if (!uuidSchema.safeParse(input.dealId).success) {
    throw new DealEmailError("not_found", "Deal not found");
  }

  const rawSubject =
    typeof input.subject === "string" ? input.subject.replace(/\u0000/g, "") : "";
  if (/[\r\n]/.test(rawSubject)) {
    throw new DealEmailError(
      "invalid_subject",
      "Subject cannot contain line breaks"
    );
  }
  const subject = rawSubject.trim();
  if (subject.length < 1 || subject.length > 200) {
    throw new DealEmailError(
      "invalid_subject",
      "Subject must be between 1 and 200 characters"
    );
  }

  const body =
    typeof input.body === "string"
      ? input.body.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim()
      : "";
  if (body.length < 1 || body.length > 10000) {
    throw new DealEmailError(
      "invalid_body",
      "Message body must be between 1 and 10,000 characters"
    );
  }

  if (subject.includes("{{") || body.includes("{{")) {
    throw new DealEmailError(
      "unfilled_placeholder",
      "Replace all {{placeholders}} before sending"
    );
  }

  const networkId = actor.networkId;

  const [deal] = await db
    .select({
      id: deals.id,
      founderEmail: deals.founderEmail,
      folderType: folders.type,
    })
    .from(deals)
    .innerJoin(
      folders,
      and(eq(deals.folderId, folders.id), eq(folders.networkId, networkId))
    )
    .where(and(eq(deals.networkId, networkId), eq(deals.id, input.dealId)))
    .limit(1);

  if (!deal) {
    throw new DealEmailError("not_found", "Deal not found");
  }

  if (!isTemplateAllowedForFolder(templateKey, deal.folderType)) {
    throw new DealEmailError(
      "invalid_folder_for_template",
      "This template cannot be sent for a deal in this folder"
    );
  }

  const inserted = await db
    .insert(messages)
    .values({
      id: input.messageId,
      networkId,
      dealId: deal.id,
      templateKey,
      toEmail: deal.founderEmail,
      subject,
      body,
      sentBy: actor.id,
      status: "queued",
    })
    .onConflictDoNothing({ target: messages.id })
    .returning({ id: messages.id });

  if (inserted.length === 0) {
    const [existing] = await db
      .select({ status: messages.status })
      .from(messages)
      .where(
        and(
          eq(messages.id, input.messageId),
          eq(messages.networkId, networkId),
          eq(messages.dealId, deal.id)
        )
      )
      .limit(1);

    if (!existing) {
      throw new DealEmailError(
        "invalid_message_id",
        "Could not send email with this message ID"
      );
    }

    return {
      delivered: existing.status === "sent",
      duplicate: true,
      status: existing.status,
    };
  }

  const delivery = await deliverMessage({
    networkId,
    messageId: input.messageId,
    actorId: actor.id,
  });

  return {
    delivered: delivery.delivered,
    duplicate: false,
    status: delivery.delivered ? "sent" : "failed",
  };
}
