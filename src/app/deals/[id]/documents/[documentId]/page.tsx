import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { DocumentViewer } from "@/components/deals/document-viewer";
import { getCurrentSession } from "@/lib/auth/session";
import { getDealDocumentForViewer } from "@/lib/deals/document-open";
import { formatFileSize } from "@/lib/deals/format";
import { t } from "@/lib/i18n";

async function DealDocumentContent({
  params,
}: {
  params: Promise<{ id: string; documentId: string }>;
}) {
  const { id, documentId } = await params;
  const session = await getCurrentSession();
  if (!session) {
    redirect(
      `/login?next=${encodeURIComponent(`/deals/${id}/documents/${documentId}`)}`
    );
  }

  const meta = await getDealDocumentForViewer(session.actor, id, documentId);
  if (!meta) {
    notFound();
  }

  const { document: doc, networkSettings } = meta;

  return (
    <AppShell
      session={session}
      currentPath="/deals"
      brandColour={networkSettings.brandColour}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
        <div>
          <Link
            href={`/deals/${doc.dealId}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{t("deals.backToDeal", { company: doc.companyName })}</span>
          </Link>
        </div>

        <DocumentViewer
          documentId={doc.id}
          fileName={doc.fileName}
          mimeType={doc.mimeType}
          kindLabel={t(`deals.documentKind.${doc.kind}`)}
          sizeLabel={formatFileSize(doc.sizeBytes)}
          labels={{
            download: t("deals.downloadDocument"),
            downloading: t("deals.downloadingDocument"),
            loading: t("deals.viewer.loading"),
            loadError: t("deals.viewer.loadError"),
            tryAgain: t("deals.viewer.tryAgain"),
            pageAriaLabel: t("deals.viewer.pageAriaLabel"),
            downloadHint: t("deals.viewer.downloadHint"),
            downloadError: t("deals.viewer.downloadError"),
          }}
        />
      </div>
    </AppShell>
  );
}

export default function DealDocumentPage(
  props: PageProps<"/deals/[id]/documents/[documentId]">
) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-24">
          <p className="text-sm text-muted-foreground">
            {t("deals.viewer.loading")}
          </p>
        </main>
      }
    >
      <DealDocumentContent params={props.params} />
    </Suspense>
  );
}
