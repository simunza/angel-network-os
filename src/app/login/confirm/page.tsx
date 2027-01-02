import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sanitizeNextPath } from "@/lib/auth/next-path";
import { resolvePublicNetwork } from "@/lib/auth/tenant";
import { t } from "@/lib/i18n";
import { confirmSignInAction } from "../actions";

type SearchParams = Promise<{ token?: string | string[]; next?: string | string[] }>;

/** Shows a button and changes nothing, because mail scanners open links. */
async function ConfirmContent({ searchParams }: { searchParams: SearchParams }) {
  const { token, next } = await searchParams;
  if (typeof token !== "string" || !token) redirect("/login?error=invalid");

  const network = await resolvePublicNetwork((await headers()).get("host"));
  const nextPath = sanitizeNextPath(typeof next === "string" ? next : null);

  return (
    <form action={confirmSignInAction} className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {t("auth.loginTitle", { networkName: network?.name ?? t("app.name") })}
      </h1>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="next" value={nextPath} />
      <button
        type="submit"
        className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-md bg-[var(--brand)] px-4 py-2 text-base font-medium text-white hover:opacity-90"
      >
        {t("auth.confirmButton")}
      </button>
    </form>
  );
}

export default function ConfirmSignInPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <Suspense fallback={<p role="status">{t("auth.confirmLoading")}</p>}>
        <ConfirmContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
