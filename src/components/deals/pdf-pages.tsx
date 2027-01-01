"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_PIXEL_RATIO = 2;

export interface PdfPagesProps {
  url: string;
  loadingText: string;
  errorText: string;
  tryAgainLabel: string;
  pageAriaLabelTemplate: string;
  onRetry?: () => void;
}

export function PdfPages({
  url,
  loadingText,
  errorText,
  tryAgainLabel,
  pageAriaLabelTemplate,
  onRetry,
}: PdfPagesProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;

    async function load() {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url
      ).toString();
      if (cancelled) return;
      const task = pdfjs.getDocument({ url });
      destroy = () => task.destroy();
      const loaded = await task.promise;
      if (!cancelled) setPdf(loaded);
    }

    load().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [url]);

  if (failed) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm"
      >
        <p className="font-medium text-destructive">{errorText}</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className={cn(
              buttonVariants({ variant: "outline", size: "default" }),
              "h-9 cursor-pointer px-4"
            )}
          >
            {tryAgainLabel}
          </button>
        ) : null}
      </div>
    );
  }

  if (!pdf) {
    return (
      <p role="status" className="py-8 text-center text-sm text-muted-foreground">
        {loadingText}
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-4">
      {Array.from({ length: pdf.numPages }, (_, i) => (
        <li
          key={i + 1}
          className="overflow-hidden rounded-lg border border-border bg-white shadow-sm"
        >
          <PdfPage
            pdf={pdf}
            pageNumber={i + 1}
            ariaLabel={pageAriaLabelTemplate
              .replace("{page}", String(i + 1))
              .replace("{total}", String(pdf.numPages))}
          />
        </li>
      ))}
    </ol>
  );
}

function PdfPage({
  pdf,
  pageNumber,
  ariaLabel,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  ariaLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let cancelRender: (() => void) | null = null;

    async function render(target: HTMLCanvasElement) {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: (target.clientWidth / base.width) * ratio,
      });
      // Keep the page's own shape: decks can be 16:9, 4:3 or A4.
      target.style.aspectRatio = `${base.width} / ${base.height}`;
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      const task = page.render({ canvas: target, viewport });
      cancelRender = () => task.cancel();
      await task.promise;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        render(canvas).catch(() => {
          // A cancelled render rejects; nothing to show.
        });
      },
      { rootMargin: "600px" }
    );
    observer.observe(canvas);
    return () => {
      cancelled = true;
      observer.disconnect();
      cancelRender?.();
    };
  }, [pdf, pageNumber]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={ariaLabel}
      className="block aspect-video h-auto w-full bg-white"
    />
  );
}
