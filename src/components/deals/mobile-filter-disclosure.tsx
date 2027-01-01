"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface MobileFilterDisclosureProps {
  defaultOpen: boolean;
  label: string;
  activeCount: number;
  children: ReactNode;
}

export function MobileFilterDisclosure({
  defaultOpen,
  label,
  activeCount,
  children,
}: MobileFilterDisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  return (
    <>
      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            buttonVariants({ variant: "outline", size: "default" }),
            "h-9 w-full justify-between px-3"
          )}
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>{label}</span>
            {activeCount > 0 ? (
              <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">
                {activeCount}
              </span>
            ) : null}
          </span>
          <ChevronDown
            className={cn("size-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </div>

      <div
        id={panelId}
        className={cn(
          open ? "grid gap-3 sm:grid-cols-2" : "hidden",
          "md:contents"
        )}
      >
        {children}
      </div>
    </>
  );
}
