"use client";

import { useId, useState, type FormEvent } from "react";
import { t } from "@/lib/i18n";

export interface ApplyFormProps {
  networkName: string;
  sectors: string[];
  stages: string[];
  currencies: string[];
  defaultCurrency: string;
  instruments: string[];
  countriesAccepted: "any" | string[];
  maxDeckSizeMb: number;
  financialStatementsRequired: boolean;
  consentParagraphs: string[];
  consentVersion: number;
}

export function ApplyForm(props: ApplyFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(true);
  const [consentParagraphs, setConsentParagraphs] = useState(
    props.consentParagraphs
  );
  const [consentVersion, setConsentVersion] = useState(props.consentVersion);

  const ids = {
    companyName: useId(),
    founderName: useId(),
    founderEmail: useId(),
    founderPhone: useId(),
    country: useId(),
    countryHint: useId(),
    city: useId(),
    sector: useId(),
    stage: useId(),
    currency: useId(),
    askAmount: useId(),
    askHint: useId(),
    instrument: useId(),
    summary: useId(),
    summaryHint: useId(),
    deck: useId(),
    deckHint: useId(),
    financials: useId(),
    financialsHint: useId(),
    consent: useId(),
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const formData = new FormData(event.currentTarget);
      const response = await fetch("/api/apply", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        ok?: boolean;
        email?: string;
        emailSent?: boolean;
        error?: string;
        consent?: { version: number; paragraphs: string[] };
      };

      if (!response.ok || !data.ok) {
        if (response.status === 409 && data.consent) {
          // The consent wording changed while the founder was typing. Show
          // the new wording and the new version; remounting the checkbox
          // (keyed by version) requires a fresh tick. The other fields keep
          // their values because they stay mounted.
          setConsentParagraphs(data.consent.paragraphs);
          setConsentVersion(data.consent.version);
        }
        setErrorMessage(data.error ?? "Submission failed. Please review the form.");
        return;
      }

      setSubmittedEmail(data.email ?? "");
      setEmailSent(data.emailSent ?? true);
    } catch {
      setErrorMessage("Network error while submitting. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedEmail !== null) {
    return (
      <section
        role="status"
        aria-live="polite"
        className="space-y-3 rounded-lg border border-emerald-300 bg-emerald-50 p-6 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
      >
        <h2 className="text-xl font-semibold">{t("apply.successTitle")}</h2>
        <p className="text-base">
          {emailSent
            ? t("apply.successBody", {
                networkName: props.networkName,
                email: submittedEmail,
              })
            : t("apply.successBodyNoEmail", {
                networkName: props.networkName,
                email: submittedEmail,
              })}
        </p>
      </section>
    );
  }

  const acceptedCountryHint =
    props.countriesAccepted === "any"
      ? t("apply.countryHint")
      : `Accepted ISO codes: ${props.countriesAccepted.join(", ")}`;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* The version of the consent text this page showed. The server
          refuses a submission whose version no longer matches. */}
      <input type="hidden" name="consentVersion" value={consentVersion} />

      {/* Honeypot hidden from assistive tech and keyboard order */}
      <div className="visually-hidden" aria-hidden="true">
        <label htmlFor="website-field">Website</label>
        <input
          id="website-field"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.companyName} className="text-sm font-medium">
          {t("apply.companyNameLabel")} <span aria-hidden="true">*</span>
        </label>
        <input
          id={ids.companyName}
          name="companyName"
          type="text"
          required
          maxLength={120}
          autoComplete="organization"
          className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.founderName} className="text-sm font-medium">
          {t("apply.founderNameLabel")} <span aria-hidden="true">*</span>
        </label>
        <input
          id={ids.founderName}
          name="founderName"
          type="text"
          required
          maxLength={120}
          autoComplete="name"
          className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.founderEmail} className="text-sm font-medium">
          {t("apply.founderEmailLabel")} <span aria-hidden="true">*</span>
        </label>
        <input
          id={ids.founderEmail}
          name="founderEmail"
          type="email"
          required
          autoComplete="email"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.founderPhone} className="text-sm font-medium">
          {t("apply.founderPhoneLabel")}
        </label>
        <input
          id={ids.founderPhone}
          name="founderPhone"
          type="tel"
          maxLength={40}
          autoComplete="tel"
          className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.country} className="text-sm font-medium">
            {t("apply.countryLabel")} <span aria-hidden="true">*</span>
          </label>
          <span id={ids.countryHint} className="text-xs text-zinc-600 dark:text-zinc-400">
            {acceptedCountryHint}
          </span>
          {props.countriesAccepted === "any" ? (
            <input
              id={ids.country}
              name="country"
              type="text"
              required
              minLength={2}
              maxLength={2}
              pattern="[A-Za-z]{2}"
              autoComplete="country"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-describedby={ids.countryHint}
              className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base uppercase"
            />
          ) : (
            <select
              id={ids.country}
              name="country"
              required
              aria-describedby={ids.countryHint}
              className="min-h-12 w-full rounded-md border border-zinc-400 bg-background px-3 py-2 text-base"
            >
              {props.countriesAccepted.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.city} className="text-sm font-medium">
            {t("apply.cityLabel")}
          </label>
          <span className="text-xs text-transparent select-none" aria-hidden="true">
            .
          </span>
          <input
            id={ids.city}
            name="city"
            type="text"
            maxLength={80}
            autoComplete="address-level2"
            className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.sector} className="text-sm font-medium">
            {t("apply.sectorLabel")} <span aria-hidden="true">*</span>
          </label>
          <select
            id={ids.sector}
            name="sector"
            required
            className="min-h-12 w-full rounded-md border border-zinc-400 bg-background px-3 py-2 text-base"
          >
            {props.sectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.stage} className="text-sm font-medium">
            {t("apply.stageLabel")} <span aria-hidden="true">*</span>
          </label>
          <select
            id={ids.stage}
            name="stage"
            required
            className="min-h-12 w-full rounded-md border border-zinc-400 bg-background px-3 py-2 text-base"
          >
            {props.stages.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.currency} className="text-sm font-medium">
            {t("apply.currencyLabel")} <span aria-hidden="true">*</span>
          </label>
          <select
            id={ids.currency}
            name="currency"
            required
            defaultValue={props.defaultCurrency}
            className="min-h-12 w-full rounded-md border border-zinc-400 bg-background px-3 py-2 text-base"
          >
            {props.currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor={ids.askAmount} className="text-sm font-medium">
            {t("apply.askAmountLabel")} <span aria-hidden="true">*</span>
          </label>
          <span id={ids.askHint} className="text-xs text-zinc-600 dark:text-zinc-400">
            {t("apply.askAmountHint")}
          </span>
          <input
            id={ids.askAmount}
            name="askAmount"
            type="text"
            inputMode="decimal"
            required
            pattern="\d+(\.\d{1,2})?"
            aria-describedby={ids.askHint}
            className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.instrument} className="text-sm font-medium">
          {t("apply.instrumentLabel")} <span aria-hidden="true">*</span>
        </label>
        <select
          id={ids.instrument}
          name="instrument"
          required
          className="min-h-12 w-full rounded-md border border-zinc-400 bg-background px-3 py-2 text-base"
        >
          {props.instruments.map((inst) => (
            <option key={inst} value={inst}>
              {inst}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.summary} className="text-sm font-medium">
          {t("apply.summaryLabel")} <span aria-hidden="true">*</span>
        </label>
        <span id={ids.summaryHint} className="text-xs text-zinc-600 dark:text-zinc-400">
          {t("apply.summaryHint")}
        </span>
        <textarea
          id={ids.summary}
          name="summary"
          rows={4}
          required
          minLength={10}
          maxLength={2000}
          aria-describedby={ids.summaryHint}
          className="w-full rounded-md border border-zinc-400 bg-transparent p-3 text-base"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.deck} className="text-sm font-medium">
          {t("apply.deckLabel")} <span aria-hidden="true">*</span>
        </label>
        <span id={ids.deckHint} className="text-xs text-zinc-600 dark:text-zinc-400">
          {t("apply.deckHint", { maxMb: props.maxDeckSizeMb })}
        </span>
        <input
          id={ids.deck}
          name="deck"
          type="file"
          required
          accept=".pdf,application/pdf"
          aria-describedby={ids.deckHint}
          className="min-h-12 text-sm file:mr-3 file:min-h-10 file:rounded-md file:border file:border-zinc-300 file:bg-zinc-100 file:px-3 file:text-sm file:font-medium dark:file:border-zinc-700 dark:file:bg-zinc-800"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.financials} className="text-sm font-medium">
          {t("apply.financialsLabel")}{" "}
          {props.financialStatementsRequired ? (
            <span aria-hidden="true">*</span>
          ) : (
            <span className="font-normal text-zinc-500">
              ({t("apply.optionalLabel")})
            </span>
          )}
        </label>
        <span id={ids.financialsHint} className="text-xs text-zinc-600 dark:text-zinc-400">
          {t("apply.financialsHint", { maxMb: props.maxDeckSizeMb })}
        </span>
        <input
          id={ids.financials}
          name="financials"
          type="file"
          required={props.financialStatementsRequired}
          accept=".pdf,.xlsx,.xls,.csv,application/pdf,text/csv"
          aria-describedby={ids.financialsHint}
          className="min-h-12 text-sm file:mr-3 file:min-h-10 file:rounded-md file:border file:border-zinc-300 file:bg-zinc-100 file:px-3 file:text-sm file:font-medium dark:file:border-zinc-700 dark:file:bg-zinc-800"
        />
      </div>

      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-semibold">
          {t("apply.consentSectionTitle")}
        </legend>

        <div className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
          {consentParagraphs.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>

        <div className="flex items-start gap-3 pt-2">
          <input
            key={consentVersion}
            id={ids.consent}
            name="consentAccepted"
            type="checkbox"
            required
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]"
          />
          <label htmlFor={ids.consent} className="text-sm font-medium">
            {t("apply.consentCheckbox", { networkName: props.networkName })}
          </label>
        </div>
      </fieldset>

      {errorMessage ? (
        <p
          role="alert"
          aria-live="assertive"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
        >
          {errorMessage}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-md bg-[var(--brand)] px-5 py-3 text-base font-medium text-white hover:opacity-90 disabled:opacity-60"
      >
        {submitting ? t("apply.submittingButton") : t("apply.submitButton")}
      </button>
    </form>
  );
}
