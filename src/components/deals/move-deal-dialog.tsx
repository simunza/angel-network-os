"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { moveDealAction, type ActionResult } from "@/app/deals/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface MoveFolderOption {
  id: string;
  name: string;
  type: "inbox" | "working" | "committee" | "invested" | "rejected" | "on_hold";
  visibleToMembers: boolean;
}

export interface MoveDealDialogProps {
  dealId: string;
  companyName: string;
  currentFolderId: string;
  folders: MoveFolderOption[];
  rejectionReasons: string[];
  buttonSize?: "sm" | "default";
  labels: {
    trigger: string;
    title: string;
    toFolder: string;
    chooseFolder: string;
    reasonLabel: string;
    chooseReason: string;
    membersWarning: string;
    confirm: string;
    moving: string;
    cancel: string;
  };
}

const selectClassName =
  "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-sm text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function MoveDealDialog({
  dealId,
  companyName,
  currentFolderId,
  folders,
  rejectionReasons,
  buttonSize = "default",
  labels,
}: MoveDealDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const folderSelectId = useId();
  const reasonSelectId = useId();

  const [selectedFolderId, setSelectedFolderId] = useState("");
  const [selectedReason, setSelectedReason] = useState("");
  const [state, formAction, isPending] = useActionState<ActionResult | null, FormData>(
    moveDealAction,
    null
  );

  const targetFolders = folders.filter((f) => f.id !== currentFolderId);
  const selectedFolder = targetFolders.find((f) => f.id === selectedFolderId) ?? null;
  const isRejectedTarget = selectedFolder?.type === "rejected";
  const showsMembersWarning = Boolean(selectedFolder?.visibleToMembers);

  useEffect(() => {
    if (state?.ok) {
      dialogRef.current?.close();
    }
  }, [state]);

  function openDialog() {
    setSelectedFolderId("");
    setSelectedReason("");
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  const submitDisabled =
    isPending ||
    !selectedFolderId ||
    (isRejectedTarget && !selectedReason);

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={cn(
          buttonVariants({ variant: "outline", size: buttonSize }),
          buttonSize === "sm" ? "h-8 px-2.5" : "min-h-9 px-3",
          "cursor-pointer"
        )}
      >
        {labels.trigger}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto w-[min(92vw,28rem)] rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl"
      >
        <h1 id={titleId} className="text-lg font-semibold tracking-tight">
          {labels.title.replace("{company}", companyName)}
        </h1>

        <form action={formAction} className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="dealId" value={dealId} />
          <input type="hidden" name="fromFolderId" value={currentFolderId} />

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={folderSelectId}
              className="text-xs font-medium text-muted-foreground"
            >
              {labels.toFolder}
            </label>
            <select
              id={folderSelectId}
              name="toFolderId"
              value={selectedFolderId}
              onChange={(e) => {
                setSelectedFolderId(e.target.value);
                setSelectedReason("");
              }}
              required
              autoFocus
              className={selectClassName}
            >
              <option value="">{labels.chooseFolder}</option>
              {targetFolders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>

          {isRejectedTarget ? (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={reasonSelectId}
                className="text-xs font-medium text-muted-foreground"
              >
                {labels.reasonLabel}
              </label>
              <select
                id={reasonSelectId}
                name="rejectionReason"
                value={selectedReason}
                onChange={(e) => setSelectedReason(e.target.value)}
                required
                className={selectClassName}
              >
                <option value="">{labels.chooseReason}</option>
                {rejectionReasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {showsMembersWarning ? (
            <p
              role="note"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-medium text-foreground"
            >
              {labels.membersWarning}
            </p>
          ) : null}

          {state?.error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {state.error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeDialog}
              className={cn(
                buttonVariants({ variant: "outline", size: "default" }),
                "h-9 cursor-pointer px-3"
              )}
            >
              {labels.cancel}
            </button>
            <button
              type="submit"
              disabled={submitDisabled}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "h-9 cursor-pointer px-4"
              )}
            >
              {isPending ? labels.moving : labels.confirm}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
