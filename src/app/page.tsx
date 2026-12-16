import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";

async function WorkspaceHome() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  const roleLabel =
    session.user.role === "member" && session.actor.committeeIds.length > 0
      ? t("roles.committee_member")
      : t(`roles.${session.user.role}`);

  const canImportCsv = can(session.actor, "import.csv", {
    networkId: session.network.id,
  });

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              {session.network.name}
            </p>
            <p className="text-base font-semibold">{t("app.name")}</p>
          </div>
          <nav aria-label="Primary" className="flex items-center gap-4">
            <Link
              href="/apply"
              className="inline-flex min-h-12 items-center rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              {t("dashboard.navApply")}
            </Link>
            {canImportCsv ? (
              <Link
                href="/admin/import"
                className="inline-flex min-h-12 items-center rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {t("dashboard.navImport")}
              </Link>
            ) : null}
            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="inline-flex min-h-12 cursor-pointer items-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                {t("auth.signOut")}
              </button>
            </form>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-12">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            {t("dashboard.welcome", { name: session.user.name })}
          </h1>
          <p className="text-base text-zinc-600 dark:text-zinc-400">
            {t("dashboard.statusFoundation")}
          </p>
        </div>

        <dl className="grid gap-4 rounded-lg border border-zinc-200 p-6 sm:grid-cols-2 dark:border-zinc-800">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {t("dashboard.networkLabel")}
            </dt>
            <dd className="mt-1 text-base font-medium">{session.network.name}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {t("dashboard.roleLabel")}
            </dt>
            <dd className="mt-1 text-base font-medium">{roleLabel}</dd>
          </div>
        </dl>
      </main>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-24">
          <p className="text-sm text-zinc-500">Loading workspace...</p>
        </main>
      }
    >
      <WorkspaceHome />
    </Suspense>
  );
}
