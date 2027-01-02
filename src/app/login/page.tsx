import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { resolvePublicNetwork } from "@/lib/auth/tenant";
import { sanitizeNextPath } from "@/lib/auth/next-path";
import { t } from "@/lib/i18n";
import { LoginForm } from "./login-form";

async function LoginContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ next?: string; error?: string }>;
}) {
  const session = await getCurrentSession();
  const params = await searchParamsPromise;
  const nextPath = sanitizeNextPath(params.next);

  if (session) {
    redirect(nextPath);
  }

  const requestHeaders = await headers();
  const network = await resolvePublicNetwork(requestHeaders.get("host"));
  const networkName = network?.name ?? t("app.name");

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("auth.loginTitle", { networkName })}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("auth.loginSubtitle")}
        </p>
      </div>

      {params.error === "invalid" ? (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
        >
          {t("auth.invalidOrExpiredLink")}
        </p>
      ) : null}

      <LoginForm nextPath={nextPath} />

      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        Raising funding?{" "}
        <Link href="/apply" className="font-medium underline">
          {t("dashboard.navApply")}
        </Link>
      </p>
    </main>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
          <p className="text-sm text-zinc-500">Loading sign-in...</p>
        </main>
      }
    >
      <LoginContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
