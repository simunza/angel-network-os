"use client";

import { useActionState, useId, useState } from "react";
import { t } from "@/lib/i18n";
import { runCsvImportAction, type ImportActionState } from "./actions";

const initialState: ImportActionState = {
  status: "idle",
  message: "",
  errors: [],
};

export function ImportForm() {
  const [kind, setKind] = useState<"members" | "portfolio">("members");
  const membersRadioId = useId();
  const portfolioRadioId = useId();
  const fileId = useId();
  const textId = useId();
  const hintId = useId();

  const [state, formAction, isPending] = useActionState(
    runCsvImportAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-6">
      <fieldset className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <legend className="px-1 text-sm font-medium">{t("import.kindLabel")}</legend>

        <div className="flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <input
              id={membersRadioId}
              type="radio"
              name="kind"
              value="members"
              checked={kind === "members"}
              onChange={() => setKind("members")}
              className="h-5 w-5 accent-[var(--brand)]"
            />
            <label htmlFor={membersRadioId} className="text-sm font-medium">
              {t("import.kindMembers")}
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              id={portfolioRadioId}
              type="radio"
              name="kind"
              value="portfolio"
              checked={kind === "portfolio"}
              onChange={() => setKind("portfolio")}
              className="h-5 w-5 accent-[var(--brand)]"
            />
            <label htmlFor={portfolioRadioId} className="text-sm font-medium">
              {t("import.kindPortfolio")}
            </label>
          </div>
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={fileId} className="text-sm font-medium">
          {t("import.fileLabel")}
        </label>
        <input
          id={fileId}
          name="csvFile"
          type="file"
          accept=".csv,text/csv"
          className="min-h-12 text-sm file:mr-3 file:min-h-10 file:rounded-md file:border file:border-zinc-300 file:bg-zinc-100 file:px-3 file:text-sm file:font-medium dark:file:border-zinc-700 dark:file:bg-zinc-800"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-medium">
          {t("import.csvLabel")}
        </label>
        <p id={hintId} className="text-xs text-zinc-600 dark:text-zinc-400">
          {kind === "members"
            ? t("import.membersFormatHint")
            : t("import.portfolioFormatHint")}
        </p>
        <textarea
          id={textId}
          name="csvText"
          rows={8}
          aria-describedby={hintId}
          className="w-full rounded-md border border-zinc-400 bg-transparent p-3 font-mono text-sm"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-md bg-[var(--brand)] px-5 py-2 text-base font-medium text-white hover:opacity-90 disabled:opacity-60"
      >
        {t("import.submitButton")}
      </button>

      {state.status !== "idle" ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          aria-live="polite"
          className={
            state.status === "error"
              ? "space-y-2 rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              : "rounded-md border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          }
        >
          <p className="font-medium">{state.message}</p>
          {state.errors.length > 0 ? (
            <ul className="list-disc pl-5">
              {state.errors.map((err, idx) => (
                <li key={`${err.rowNumber}-${idx}`}>
                  Row {err.rowNumber}: {err.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
