"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { addNoteAction, type ActionResult } from "@/app/deals/actions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DealNoteDisplay {
  id: string;
  body: string;
  authorName: string;
  folderName: string;
  dateLabel: string;
}

interface DealNotesProps {
  dealId: string;
  canAddNote: boolean;
  notes: DealNoteDisplay[];
  labels: {
    visibility: string;
    placeholder: string;
    submit: string;
    submitting: string;
    empty: string;
  };
}

export function DealNotes({
  dealId,
  canAddNote,
  notes,
  labels,
}: DealNotesProps) {
  const textareaId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, isPending] = useActionState<ActionResult | null, FormData>(
    addNoteAction,
    null
  );

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <div className="flex flex-col gap-5">
      {canAddNote ? (
        <form ref={formRef} action={formAction} className="flex flex-col gap-2.5">
          <input type="hidden" name="dealId" value={dealId} />
          <label htmlFor={textareaId} className="visually-hidden">
            {labels.placeholder}
          </label>
          <textarea
            id={textareaId}
            name="body"
            rows={3}
            maxLength={5000}
            required
            placeholder={labels.placeholder}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{labels.visibility}</p>
            <button
              type="submit"
              disabled={isPending}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "h-9 cursor-pointer px-4"
              )}
            >
              {isPending ? labels.submitting : labels.submit}
            </button>
          </div>
          {state?.error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {state.error}
            </p>
          ) : null}
        </form>
      ) : null}

      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{labels.empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {notes.map((note) => (
            <li key={note.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{note.authorName}</span>
                <span>·</span>
                <span className="tabular-nums">{note.dateLabel}</span>
                <Badge variant="outline">{note.folderName}</Badge>
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {note.body}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
