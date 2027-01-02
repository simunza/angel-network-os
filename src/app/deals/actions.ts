"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/lib/auth/session";
import {
  addNote,
  assignDeal,
  DealActionError,
  moveDeal,
  type DealActionErrorCode,
} from "@/lib/deals/actions";
import {
  DEAL_EMAIL_TEMPLATES,
  DealEmailError,
  prepareDealEmail,
  sendDealEmail,
  type DealEmailErrorCode,
  type DealEmailTemplateKey,
} from "@/lib/deals/email";
import { t } from "@/lib/i18n";
import { can, ForbiddenError } from "@/lib/permissions";

export interface ActionResult {
  ok: boolean;
  code?: DealActionErrorCode;
  error?: string;
  message?: string;
  stageEmailTemplate?: DealEmailTemplateKey | null;
}

export interface PrepareEmailActionResult {
  ok: boolean;
  error?: string;
  toEmail?: string;
  templateKey?: DealEmailTemplateKey;
  subject?: string;
  body?: string;
}

export interface SendEmailActionResult {
  ok: boolean;
  delivered?: boolean;
  status?: "queued" | "sent" | "failed";
  error?: string;
  message?: string;
}

function mapActionError(code: DealActionErrorCode): string {
  switch (code) {
    case "not_found":
      return t("deals.actions.notFound");
    case "invalid_assignee":
      return t("deals.actions.invalidAssignee");
    case "invalid_folder":
      return t("deals.actions.invalidFolder");
    case "same_folder":
      return t("deals.actions.sameFolder");
    case "reason_required":
      return t("deals.actions.reasonRequired");
    case "reason_not_allowed":
      return t("deals.actions.reasonNotAllowed");
    case "invalid_reason":
      return t("deals.actions.invalidReason");
    case "review_open":
      return t("deals.actions.reviewOpen");
    case "conflict":
      return t("deals.actions.conflict");
    case "invalid_input":
      return t("deals.actions.invalidNote");
  }
}

function handleActionFailure(err: unknown, actionName: string): ActionResult {
  if (err instanceof ForbiddenError) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }
  if (err instanceof DealActionError) {
    return { ok: false, code: err.code, error: mapActionError(err.code) };
  }
  // Never log raw error messages, database details, note bodies, or emails.
  console.error(
    `[deals/${actionName}] failed:`,
    err instanceof Error ? err.name : "UnknownError"
  );
  return { ok: false, error: t("deals.actions.unexpectedError") };
}

export async function assignDealAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  const dealId = String(formData.get("dealId") ?? "");
  const rawAssignee = String(formData.get("assigneeId") ?? "").trim();
  const assigneeId = rawAssignee.length > 0 ? rawAssignee : null;

  try {
    await assignDeal(session.actor, { dealId, assigneeId });
    revalidatePath("/deals");
    revalidatePath(`/deals/${dealId}`);
    return { ok: true, message: t("deals.actions.assignSaved") };
  } catch (err) {
    return handleActionFailure(err, "assign");
  }
}

export async function addNoteAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  const dealId = String(formData.get("dealId") ?? "");
  const body = String(formData.get("body") ?? "");

  try {
    await addNote(session.actor, { dealId, body });
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleActionFailure(err, "note");
  }
}

export async function moveDealAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  const dealId = String(formData.get("dealId") ?? "");
  const fromFolderId = String(formData.get("fromFolderId") ?? "");
  const toFolderId = String(formData.get("toFolderId") ?? "");
  const rawReason = String(formData.get("rejectionReason") ?? "").trim();

  try {
    const moved = await moveDeal(session.actor, {
      dealId,
      fromFolderId,
      toFolderId,
      rejectionReason: rawReason.length > 0 ? rawReason : undefined,
    });
    revalidatePath("/deals");
    revalidatePath(`/deals/${dealId}`);

    let stageEmailTemplate: DealEmailTemplateKey | null = null;
    if (
      moved.stageEmailTemplate &&
      (DEAL_EMAIL_TEMPLATES as readonly string[]).includes(
        moved.stageEmailTemplate
      )
    ) {
      const candidate = moved.stageEmailTemplate as DealEmailTemplateKey;
      if (
        can(session.actor, "deal.email", {
          networkId: session.network.id,
          templateKey: candidate,
        })
      ) {
        stageEmailTemplate = candidate;
      }
    }

    return { ok: true, stageEmailTemplate };
  } catch (err) {
    return handleActionFailure(err, "move");
  }
}

function mapEmailError(code: DealEmailErrorCode): string {
  switch (code) {
    case "not_found":
      return t("deals.actions.notFound");
    case "invalid_template":
      return t("deals.email.invalidTemplate");
    case "invalid_folder_for_template":
      return t("deals.email.invalidFolderForTemplate");
    case "template_not_found":
      return t("deals.email.templateNotFound");
    case "invalid_subject":
      return t("deals.email.invalidSubject");
    case "invalid_body":
      return t("deals.email.invalidBody");
    case "unfilled_placeholder":
      return t("deals.email.unfilledPlaceholder");
    case "invalid_message_id":
      return t("deals.actions.unexpectedError");
  }
}

export async function prepareDealEmailAction(
  dealId: string,
  templateKey: string
): Promise<PrepareEmailActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  try {
    const prepared = await prepareDealEmail(session.actor, {
      dealId,
      templateKey,
    });
    return {
      ok: true,
      toEmail: prepared.toEmail,
      templateKey: prepared.templateKey,
      subject: prepared.subject,
      body: prepared.body,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: t("deals.actions.forbidden") };
    }
    if (err instanceof DealEmailError) {
      return { ok: false, error: mapEmailError(err.code) };
    }
    console.error(
      "[deals/email-prepare] failed:",
      err instanceof Error ? err.name : "UnknownError"
    );
    return { ok: false, error: t("deals.actions.unexpectedError") };
  }
}

export async function sendDealEmailAction(
  _prevState: SendEmailActionResult | null,
  formData: FormData
): Promise<SendEmailActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, error: t("deals.actions.forbidden") };
  }

  const messageId = String(formData.get("messageId") ?? "");
  const dealId = String(formData.get("dealId") ?? "");
  const templateKey = String(formData.get("templateKey") ?? "");
  const subject = String(formData.get("subject") ?? "");
  const body = String(formData.get("body") ?? "");

  try {
    const result = await sendDealEmail(session.actor, {
      messageId,
      dealId,
      templateKey,
      subject,
      body,
    });
    revalidatePath(`/deals/${dealId}`);
    if (result.status === "sent") {
      return {
        ok: true,
        delivered: true,
        status: "sent",
        message: t("deals.email.sentSuccess"),
      };
    }
    if (result.status === "queued") {
      return {
        ok: false,
        delivered: false,
        status: "queued",
        error: t("deals.email.mayHaveBeenSent"),
      };
    }
    return {
      ok: false,
      delivered: false,
      status: "failed",
      error: t("deals.email.sendFailed"),
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: t("deals.actions.forbidden") };
    }
    if (err instanceof DealEmailError) {
      return { ok: false, error: mapEmailError(err.code) };
    }
    console.error(
      "[deals/email-send] failed:",
      err instanceof Error ? err.name : "UnknownError"
    );
    return { ok: false, error: t("deals.email.sendFailed") };
  }
}
