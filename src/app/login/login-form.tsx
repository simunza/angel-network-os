"use client";

import { useActionState, useId } from "react";
import { t } from "@/lib/i18n";
import { requestMagicLinkAction, type LoginActionState } from "./actions";

const initialState: LoginActionState = {
  status: "idle",
  message: "",
};

export function LoginForm({ nextPath }: { nextPath: string }) {
  const emailId = useId();
  const hintId = useId();
  const [state, formAction, isPending] = useActionState(
    requestMagicLinkAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={nextPath} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor={emailId} className="text-sm font-medium">
          {t("auth.emailLabel")}
        </label>
        <span id={hintId} className="text-xs text-zinc-600 dark:text-zinc-400">
          {t("auth.emailPlaceholder")}
        </span>
        <input
          id={emailId}
          name="email"
          type="email"
          required
          autoComplete="email"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          aria-describedby={hintId}
          className="min-h-12 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-base"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-md bg-[var(--brand)] px-4 py-2 text-base font-medium text-white hover:opacity-90 disabled:opacity-60"
      >
        {isPending ? t("auth.submittingButton") : t("auth.submitButton")}
      </button>

      {state.status !== "idle" ? (
        <p
          role={state.status === "error" ? "alert" : "status"}
          aria-live="polite"
          className={
            state.status === "error"
              ? "rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              : "rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          }
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
