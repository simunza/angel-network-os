import { and, asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  committees,
  deals,
  documents,
  emailTemplates,
  folders,
  messages,
  networkSettings,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { intakeEmailLimiter, intakeIpLimiter } from "@/lib/auth/rate-limit";
import { resolvePublicNetwork } from "@/lib/auth/tenant";
import {
  CONSENT_FALLBACK_TEXT,
  renderConsentParagraphs,
} from "@/lib/consent/render";
import { buildIntakeSchema } from "@/lib/deals/intake";
import { deliverMessage } from "@/lib/email/deliver";
import { renderTemplate } from "@/lib/email/templates";
import { getEnv } from "@/lib/env";
import { t } from "@/lib/i18n";
import { parseNetworkSettings } from "@/lib/settings/schema";
import {
  deletePrivateObject,
  putPrivateObject,
} from "@/lib/storage/s3";
import {
  generateStorageKey,
  validateUploadedFile,
} from "@/lib/storage/validation";

/**
 * Logs a route failure without the error object itself. Drizzle errors
 * include the query parameters, which hold the founder's name, email and
 * phone, so only the label, the error's name and the database error code
 * (from err.cause, when present) may be logged.
 */
function logRouteFailure(label: string, err: unknown): void {
  const errorName = err instanceof Error ? err.name : "Error";
  const cause = (err as { cause?: unknown } | null)?.cause;
  const causeCode =
    cause && typeof cause === "object" && "code" in cause
      ? String((cause as { code: unknown }).code)
      : undefined;
  console.error(
    causeCode ? `${label}: ${errorName} (${causeCode})` : `${label}: ${errorName}`
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const hostHeader = request.headers.get("host");
  const network = await resolvePublicNetwork(hostHeader);
  if (!network) {
    return NextResponse.json(
      { error: "Network could not be resolved." },
      { status: 404 }
    );
  }

  const [settingsRow] = await db
    .select()
    .from(networkSettings)
    .where(eq(networkSettings.networkId, network.id))
    .limit(1);

  const settings = parseNetworkSettings(settingsRow?.settings ?? {});
  if (!settings.deals.intakeOpen) {
    return NextResponse.json(
      { error: settings.deals.intakeClosedMessage },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart form submission." },
      { status: 400 }
    );
  }

  // Honeypot check: silently reject automated bots without leaking details
  const honeypot = String(formData.get("website") ?? "").trim();
  if (honeypot.length > 0) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }

  // The form carries the consent version it displayed. If the wording
  // changed while the founder was filling it in, refuse before storing
  // anything, so the recorded version is always the one the founder read.
  const rawConsentVersion = String(formData.get("consentVersion") ?? "").trim();
  const submittedConsentVersion = /^\d+$/.test(rawConsentVersion)
    ? Number.parseInt(rawConsentVersion, 10)
    : Number.NaN;
  const currentConsentVersion = settingsRow?.consentVersion ?? 1;
  if (
    Number.isNaN(submittedConsentVersion) ||
    submittedConsentVersion !== currentConsentVersion
  ) {
    // Send the wording the founder must now agree to, so the form can show
    // it and ask for a fresh tick without losing what was already typed.
    const committeeRows = await db
      .select({ name: committees.name })
      .from(committees)
      .where(eq(committees.networkId, network.id))
      .orderBy(asc(committees.position));
    const committeeNames =
      committeeRows.length > 0
        ? committeeRows.map((row) => row.name).join(", ")
        : "review committees";
    const env = getEnv();
    const paragraphs = renderConsentParagraphs({
      consentText: settingsRow?.consentText ?? CONSENT_FALLBACK_TEXT,
      networkName: network.name,
      committeeNames,
      storageProvider: env.STORAGE_PROVIDER_LABEL,
      storageLocation: env.STORAGE_LOCATION_LABEL,
      retentionMonths: settings.consent.retentionMonths,
      privacyContactEmail: env.EMAIL_REPLY_TO,
    });

    return NextResponse.json(
      {
        error: t("apply.consentChanged"),
        consent: { version: currentConsentVersion, paragraphs },
      },
      { status: 409 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rawEmail = String(formData.get("founderEmail") ?? "").trim().toLowerCase();

  if (!intakeIpLimiter.check(`intake-ip:${ip}`).allowed) {
    return NextResponse.json(
      { error: "Too many applications from this address. Please try again later." },
      { status: 429 }
    );
  }

  const intakeSchema = buildIntakeSchema(settings);
  const parsed = intakeSchema.safeParse({
    companyName: formData.get("companyName"),
    founderName: formData.get("founderName"),
    founderEmail: formData.get("founderEmail"),
    founderPhone: formData.get("founderPhone") ?? undefined,
    country: formData.get("country"),
    city: formData.get("city") ?? undefined,
    sector: formData.get("sector"),
    stage: formData.get("stage"),
    currency: formData.get("currency"),
    askAmount: formData.get("askAmount"),
    instrument: formData.get("instrument"),
    summary: formData.get("summary"),
    consentAccepted: formData.get("consentAccepted"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message ?? "Please check the highlighted fields.",
        issues: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const maxSizeBytes = settings.deals.maxDeckSizeMb * 1024 * 1024;
  const deckEntry = formData.get("deck");
  if (!(deckEntry instanceof File) || deckEntry.size === 0) {
    return NextResponse.json(
      { error: "Please attach your pitch deck PDF." },
      { status: 400 }
    );
  }

  const deckBytes = Buffer.from(await deckEntry.arrayBuffer());
  const deckValidation = validateUploadedFile(deckBytes, {
    field: "deck",
    fileName: deckEntry.name,
    declaredMimeType: deckEntry.type,
    maxSizeBytes,
  });
  if (!deckValidation.ok) {
    return NextResponse.json({ error: deckValidation.reason }, { status: 400 });
  }

  const financialsEntry = formData.get("financials");
  let financialsPayload: {
    fileName: string;
    bytes: Buffer;
    mimeType: string;
    sizeBytes: number;
  } | null = null;

  if (financialsEntry instanceof File && financialsEntry.size > 0) {
    const finBytes = Buffer.from(await financialsEntry.arrayBuffer());
    const finValidation = validateUploadedFile(finBytes, {
      field: "financials",
      fileName: financialsEntry.name,
      declaredMimeType: financialsEntry.type,
      maxSizeBytes,
    });
    if (!finValidation.ok) {
      return NextResponse.json({ error: finValidation.reason }, { status: 400 });
    }
    financialsPayload = {
      fileName: financialsEntry.name,
      bytes: finBytes,
      mimeType: finValidation.mimeType,
      sizeBytes: finValidation.sizeBytes,
    };
  } else if (settings.deals.financialStatementsRequired) {
    return NextResponse.json(
      { error: "Financial statements are required by this network." },
      { status: 400 }
    );
  }

  const [inboxFolder] = await db
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.networkId, network.id), eq(folders.type, "inbox")))
    .limit(1);

  if (!inboxFolder) {
    return NextResponse.json(
      { error: "Network intake folder is not configured." },
      { status: 500 }
    );
  }

  // The email limit only counts attempts that got past validation, so a
  // founder who corrects a few mistakes isn't locked out for the hour.
  if (rawEmail && !intakeEmailLimiter.check(`intake-email:${rawEmail}`).allowed) {
    return NextResponse.json(
      { error: "Too many applications for this email address. Please try again later." },
      { status: 429 }
    );
  }

  // Load and render the confirmation email before uploading anything, so a
  // failed template lookup can't leave orphaned files in storage. A broken
  // template must not stop the application: fall back to the built-in
  // default subject and body.
  const vars = {
    company_name: parsed.data.companyName,
    founder_name: parsed.data.founderName,
    network_name: network.name,
  };
  const defaultSubject = "Application received — {{company_name}}";
  const defaultBody =
    "Hi {{founder_name}},\n\nThank you for applying to {{network_name}} with {{company_name}}.";
  let subject = defaultSubject;
  let body = defaultBody;

  try {
    const [tpl] = await db
      .select()
      .from(emailTemplates)
      .where(
        and(
          eq(emailTemplates.networkId, network.id),
          eq(emailTemplates.key, "application_received"),
          eq(emailTemplates.locale, settings.identity.defaultLocale)
        )
      )
      .limit(1);
    subject = renderTemplate(tpl?.subject ?? defaultSubject, vars);
    body = renderTemplate(tpl?.body ?? defaultBody, vars);
  } catch (err) {
    logRouteFailure("Email template lookup failed", err);
    try {
      subject = renderTemplate(defaultSubject, vars);
      body = renderTemplate(defaultBody, vars);
    } catch {
      // Rendering itself is broken; keep the built-in default text so the
      // application can still be saved.
    }
  }

  const uploadedKeys: string[] = [];
  const deckKey = generateStorageKey(network.slug);
  const financialsKey = financialsPayload
    ? generateStorageKey(network.slug)
    : null;

  try {
    await putPrivateObject({
      key: deckKey,
      body: deckBytes,
      contentType: deckValidation.mimeType,
    });
    uploadedKeys.push(deckKey);

    if (financialsPayload && financialsKey) {
      await putPrivateObject({
        key: financialsKey,
        body: financialsPayload.bytes,
        contentType: financialsPayload.mimeType,
      });
      uploadedKeys.push(financialsKey);
    }
  } catch (err) {
    await Promise.allSettled(uploadedKeys.map((k) => deletePrivateObject(k)));
    logRouteFailure("Storage upload failed", err);
    return NextResponse.json(
      { error: "Unable to store uploaded documents right now." },
      { status: 503 }
    );
  }

  const now = new Date();
  let createdDealId: string;
  let createdMessageId: string;

  try {
    const created = await db.transaction(async (tx) => {
      const [deal] = await tx
        .insert(deals)
        .values({
          networkId: network.id,
          folderId: inboxFolder.id,
          companyName: parsed.data.companyName,
          founderName: parsed.data.founderName,
          founderEmail: parsed.data.founderEmail,
          founderPhone: parsed.data.founderPhone,
          country: parsed.data.country,
          city: parsed.data.city,
          sector: parsed.data.sector,
          stage: parsed.data.stage,
          askAmount: parsed.data.askAmount,
          currency: parsed.data.currency,
          instrument: parsed.data.instrument,
          summary: parsed.data.summary,
          consentVersion: submittedConsentVersion,
          consentedAt: now,
          source: "form",
          folderChangedAt: now,
        })
        .returning({ id: deals.id });

      await tx.insert(documents).values({
        networkId: network.id,
        dealId: deal.id,
        kind: "deck",
        storageKey: deckKey,
        fileName: deckEntry.name,
        mimeType: deckValidation.mimeType,
        sizeBytes: deckValidation.sizeBytes,
        uploadedBy: null,
      });

      if (financialsPayload && financialsKey) {
        await tx.insert(documents).values({
          networkId: network.id,
          dealId: deal.id,
          kind: "financials",
          storageKey: financialsKey,
          fileName: financialsPayload.fileName,
          mimeType: financialsPayload.mimeType,
          sizeBytes: financialsPayload.sizeBytes,
          uploadedBy: null,
        });
      }

      await writeAuditLog(tx, {
        networkId: network.id,
        actorId: null,
        action: "deal.submitted",
        entityType: "deal",
        entityId: deal.id,
        metadata: {
          sector: parsed.data.sector,
          stage: parsed.data.stage,
          currency: parsed.data.currency,
          consentVersion: submittedConsentVersion,
        },
        ipAddress: ip === "local" ? null : ip,
      });

      const [message] = await tx
        .insert(messages)
        .values({
          networkId: network.id,
          dealId: deal.id,
          templateKey: "application_received",
          toEmail: parsed.data.founderEmail,
          subject,
          body,
          sentBy: null,
          status: "queued",
          sentAt: null,
        })
        .returning({ id: messages.id });

      return { dealId: deal.id, messageId: message.id };
    });
    createdDealId = created.dealId;
    createdMessageId = created.messageId;
  } catch (err) {
    await Promise.allSettled(uploadedKeys.map((k) => deletePrivateObject(k)));
    logRouteFailure("Deal persistence failed", err);
    return NextResponse.json(
      { error: "Unable to save your application. Please try again." },
      { status: 500 }
    );
  }

  let emailSent = false;
  try {
    const delivery = await deliverMessage({
      networkId: network.id,
      messageId: createdMessageId,
      actorId: null,
    });
    emailSent = delivery.delivered;
  } catch (err) {
    // Nothing after the commit may turn a saved application into an error
    // response. The founder's application is safe; only the email outcome is
    // unknown.
    console.error(
      `[apply] delivery step failed: ${
        err instanceof Error ? err.name : "Error"
      }`
    );
  }

  return NextResponse.json(
    {
      ok: true,
      dealId: createdDealId,
      email: parsed.data.founderEmail,
      emailSent,
    },
    { status: 201 }
  );
}
