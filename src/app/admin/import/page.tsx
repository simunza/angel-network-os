import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { ImportForm } from "./import-form";

async function ImportContent() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login?next=/admin/import");
  }

  if (!can(session.actor, "import.csv", { networkId: session.network.id })) {
    redirect("/");
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-12">
      <div>
        <Link
          href="/"
          className="inline-flex min-h-10 items-center text-sm font-medium text-zinc-600 hover:underline dark:text-zinc-400"
        >
          ← {t("dashboard.navBackHome")}
        </Link>
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("import.title")}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("import.subtitle", { networkName: session.network.name })}
        </p>
      </div>

      <ImportForm />
    </main>
  );
}

export default function AdminImportPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-12">
          <p className="text-sm text-zinc-500">Loading importer...</p>
        </main>
      }
    >
      <ImportContent />
    </Suspense>
  );
}
