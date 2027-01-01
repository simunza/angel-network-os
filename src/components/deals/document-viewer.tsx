"use client";

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { PdfPages } from "@/components/deals/pdf-pages";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface OpenedResponse {
  url: string;
  fileName: string;
  mimeType: string;
}

// Deduplicate initial opens across React StrictMode double-effects in
// development so opening a document once writes exactly one audit entry.
const recentInlineOpens = new Map<
  string,
  { promise: Promise<OpenedResponse>; createdAt: number }
>();

async function requestDocumentOpen(
  documentId: string,
  options: { download?: boolean; forceNew?: boolean } = {}
): Promise<OpenedResponse> {
  if (!options.download && !options.forceNew) {
    const existing = recentInlineOpens.get(documentId);
    if (existing && Date.now() - existing.createdAt < 2000) {
      return existing.promise;
    }
  }

  const promise = (async () => {
    const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}/open`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options.download ? { download: true } : {}),
    });
    if (!res.ok) {
      throw new Error(`Open failed (${res.status})`);
    }
    return (await res.json()) as OpenedResponse;
  })();

  if (!options.download) {
    recentInlineOpens.set(documentId, { promise, createdAt: Date.now() });
    promise.catch(() => {
      recentInlineOpens.delete(documentId);
    });
  }

  return promise;
}

export interface DocumentViewerProps {
  documentId: string;
  fileName: string;
  mimeType: string;
  kindLabel: string;
  sizeLabel: string;
  labels: {
    download: string;
    downloading: string;
    loading: string;
    loadError: string;
    tryAgain: string;
    pageAriaLabel: string;
    downloadHint: string;
    downloadError: string;
  };
}

export function DocumentViewer({
  documentId,
  fileName,
  mimeType,
  kindLabel,
  sizeLabel,
  labels,
}: DocumentViewerProps) {
  const isPdf = mimeType === "application/pdf";
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);

  useEffect(() => {
    if (!isPdf) return;
    let cancelled = false;

    requestDocumentOpen(documentId, { forceNew: attempt > 0 })
      .then((data) => {
        if (!cancelled) {
          setSignedUrl(data.url);
          setOpenFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSignedUrl(null);
          setOpenFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [documentId, isPdf, attempt]);

  const handleRetry = useCallback(() => {
    recentInlineOpens.delete(documentId);
    setSignedUrl(null);
    setOpenFailed(false);
    setAttempt((n) => n + 1);
  }, [documentId]);

  const handleDownload = useCallback(async () => {
    setDownloading(true);
    setDownloadError(false);
    try {
      const data = await requestDocumentOpen(documentId, { download: true });
      const link = document.createElement("a");
      link.href = data.url;
      link.download = data.fileName;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  }, [documentId]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-semibold sm:text-xl">
              {fileName}
            </h1>
            <Badge variant="secondary">{kindLabel}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{sizeLabel}</p>
        </div>

        <button
          type="button"
          disabled={downloading}
          onClick={handleDownload}
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
            "min-h-10 cursor-pointer gap-2 px-4"
          )}
        >
          <Download className="size-4" aria-hidden="true" />
          <span>{downloading ? labels.downloading : labels.download}</span>
        </button>
      </div>

      {downloadError ? (
        <p role="alert" className="text-sm text-destructive">
          {labels.downloadError}
        </p>
      ) : null}

      {isPdf ? (
        openFailed ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm"
          >
            <p className="font-medium text-destructive">{labels.loadError}</p>
            <button
              type="button"
              onClick={handleRetry}
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "h-9 cursor-pointer px-4"
              )}
            >
              {labels.tryAgain}
            </button>
          </div>
        ) : signedUrl ? (
          <PdfPages
            key={signedUrl}
            url={signedUrl}
            loadingText={labels.loading}
            errorText={labels.loadError}
            tryAgainLabel={labels.tryAgain}
            pageAriaLabelTemplate={labels.pageAriaLabel}
            onRetry={handleRetry}
          />
        ) : (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            {labels.loading}
          </p>
        )
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="max-w-md text-sm text-muted-foreground">
              {labels.downloadHint}
            </p>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "min-h-10 cursor-pointer gap-2 px-4"
              )}
            >
              <Download className="size-4" aria-hidden="true" />
              <span>{downloading ? labels.downloading : labels.download}</span>
            </button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
