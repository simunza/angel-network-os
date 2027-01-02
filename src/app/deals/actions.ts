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
import { t } from "@/lib/i18n";
import { ForbiddenError } from "@/lib/permissions";

export interface ActionResult {
  ok: boolean;
  code?: DealActionErrorCode;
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
    await moveDeal(session.actor, {
      dealId,
      fromFolderId,
      toFolderId,
      rejectionReason: rawReason.length > 0 ? rawReason : undefined,
    });
    revalidatePath("/deals");
    revalidatePath(`/deals/${dealId}`);
    return { ok: true };
  } catch (err) {
    return handleActionFailure(err, "move");
  }
}
