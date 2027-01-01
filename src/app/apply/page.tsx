import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { committees, networkSettings } from "@/db/schema";
import { resolvePublicNetwork } from "@/lib/auth/tenant";
import {
  CONSENT_FALLBACK_TEXT,
  renderConsentParagraphs,
} from "@/lib/consent/render";
import { getEnv } from "@/lib/env";
import { t } from "@/lib/i18n";
import { parseNetworkSettings } from "@/lib/settings/schema";
import { ApplyForm } from "./apply-form";

async function ApplyContent() {
  const requestHeaders = await headers();
  const network = await resolvePublicNetwork(requestHeaders.get("host"));

  if (!network) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("app.name")}
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400">
          No network is configured on this instance yet.
        </p>
      </main>
    );
  }

  const [[settingsRow], committeeRows] = await Promise.all([
    db
      .select()
      .from(networkSettings)
      .where(eq(networkSettings.networkId, network.id))
      .limit(1),
    db
      .select({ name: committees.name })
      .from(committees)
      .where(eq(committees.networkId, network.id))
      .orderBy(asc(committees.position)),
  ]);

  const settings = parseNetworkSettings(settingsRow?.settings ?? {});
  const env = getEnv();

  if (!settings.deals.intakeOpen) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("apply.closedTitle")}
        </h1>
        <p className="text-base text-zinc-700 dark:text-zinc-300">
          {settings.deals.intakeClosedMessage}
        </p>
      </main>
    );
  }

  const committeeNames =
    committeeRows.length > 0
      ? committeeRows.map((c) => c.name).join(", ")
      : "review committees";

  const consentParagraphs = renderConsentParagraphs({
    consentText: settingsRow?.consentText ?? CONSENT_FALLBACK_TEXT,
    networkName: network.name,
    committeeNames,
    storageProvider: env.STORAGE_PROVIDER_LABEL,
    storageLocation: env.STORAGE_LOCATION_LABEL,
    retentionMonths: settings.consent.retentionMonths,
    privacyContactEmail: env.EMAIL_REPLY_TO,
  });

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-6 py-12">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("apply.title", { networkName: network.name })}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("apply.subtitle")}
        </p>
      </div>

      <ApplyForm
        networkName={network.name}
        sectors={settings.deals.sectors}
        stages={settings.deals.stages}
        currencies={settings.deals.currencies}
        defaultCurrency={settings.deals.defaultCurrency}
        instruments={settings.deals.instruments}
        countriesAccepted={settings.deals.countriesAccepted}
        maxDeckSizeMb={settings.deals.maxDeckSizeMb}
        financialStatementsRequired={settings.deals.financialStatementsRequired}
        consentParagraphs={consentParagraphs}
        consentVersion={settingsRow?.consentVersion ?? 1}
      />
    </main>
  );
}

export default function ApplyPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-16">
          <p className="text-sm text-zinc-500">Loading application form...</p>
        </main>
      }
    >
      <ApplyContent />
    </Suspense>
  );
}
