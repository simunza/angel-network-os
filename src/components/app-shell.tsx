import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { signOutAction } from "@/app/login/actions";
import { db } from "@/db";
import { networkSettings } from "@/db/schema";
import type { AuthenticatedSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";
import { readableTextColor } from "@/lib/ui/contrast";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AppShellProps {
  session: AuthenticatedSession;
  currentPath?: "/" | "/deals" | "/admin/import";
  brandColour?: string;
  children: ReactNode;
}

export async function AppShell({
  session,
  currentPath,
  brandColour,
  children,
}: AppShellProps) {
  let resolvedBrand = brandColour;
  if (!resolvedBrand) {
    const [settingsRow] = await db
      .select({ settings: networkSettings.settings })
      .from(networkSettings)
      .where(eq(networkSettings.networkId, session.network.id))
      .limit(1);
    resolvedBrand = parseNetworkSettings(settingsRow?.settings).identity.brandColour;
  }

  const brandForeground = readableTextColor(resolvedBrand);
  const canViewPipeline = can(session.actor, "pipeline.view", {
    networkId: session.network.id,
  });
  const canImportCsv = can(session.actor, "import.csv", {
    networkId: session.network.id,
  });

  const themeStyle = {
    "--brand": resolvedBrand,
    "--primary": resolvedBrand,
    "--primary-foreground": brandForeground,
  } as CSSProperties;

  return (
    <div style={themeStyle} className="flex min-h-full flex-col bg-background text-foreground">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            aria-current={currentPath === "/" ? "page" : undefined}
            className="min-w-0 rounded-md focus-visible:outline-offset-4"
          >
            <p className="truncate text-sm font-semibold leading-tight text-foreground">
              {session.network.name}
            </p>
            <p className="truncate text-xs text-muted-foreground">{t("app.name")}</p>
          </Link>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-2">
            {canViewPipeline ? (
              <Link
                href="/deals"
                aria-current={currentPath === "/deals" ? "page" : undefined}
                className={cn(
                  buttonVariants({
                    variant: currentPath === "/deals" ? "default" : "outline",
                    size: "default",
                  }),
                  "min-h-10 px-3",
                  currentPath === "/deals" && "font-semibold ring-2 ring-primary/30"
                )}
              >
                {t("dashboard.navDeals")}
              </Link>
            ) : null}

            <Link
              href="/apply"
              className={cn(buttonVariants({ variant: "outline", size: "default" }), "min-h-10 px-3")}
            >
              {t("dashboard.navApply")}
            </Link>

            {canImportCsv ? (
              <Link
                href="/admin/import"
                aria-current={currentPath === "/admin/import" ? "page" : undefined}
                className={cn(
                  buttonVariants({
                    variant: currentPath === "/admin/import" ? "default" : "outline",
                    size: "default",
                  }),
                  "min-h-10 px-3",
                  currentPath === "/admin/import" && "font-semibold ring-2 ring-primary/30"
                )}
              >
                {t("dashboard.navImport")}
              </Link>
            ) : null}

            <form action={signOutAction}>
              <button
                type="submit"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "default" }),
                  "min-h-10 cursor-pointer px-3"
                )}
              >
                {t("auth.signOut")}
              </button>
            </form>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
