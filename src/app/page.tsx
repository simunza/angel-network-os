import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

async function WorkspaceHome() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  const roleLabel =
    session.user.role === "member" && session.actor.committeeIds.length > 0
      ? t("roles.committee_member")
      : t(`roles.${session.user.role}`);

  const canViewPipeline = can(session.actor, "pipeline.view", {
    networkId: session.network.id,
  });

  return (
    <AppShell session={session} currentPath="/">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 py-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            {t("dashboard.welcome", { name: session.user.name })}
          </h1>
          <p className="text-base text-muted-foreground">
            {canViewPipeline
              ? t("dashboard.staffSubtitle")
              : t("dashboard.memberSubtitle")}
          </p>
          {canViewPipeline ? (
            <div className="pt-2">
              <Link
                href="/deals"
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "min-h-11 px-5"
                )}
              >
                {t("dashboard.openDeals")}
              </Link>
            </div>
          ) : null}
        </div>

        <dl className="grid gap-4 rounded-lg border border-border bg-card p-6 text-card-foreground sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("dashboard.networkLabel")}
            </dt>
            <dd className="mt-1 text-base font-medium">{session.network.name}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("dashboard.roleLabel")}
            </dt>
            <dd className="mt-1 text-base font-medium">{roleLabel}</dd>
          </div>
        </dl>
      </div>
    </AppShell>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-24">
          <p className="text-sm text-muted-foreground">Loading workspace...</p>
        </main>
      }
    >
      <WorkspaceHome />
    </Suspense>
  );
}
