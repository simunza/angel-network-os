"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { moveDealAction } from "@/app/deals/actions";
import type { DealActionErrorCode } from "@/lib/deals/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface MoveFolderOption {
  id: string;
  name: string;
  type: "inbox" | "working" | "invested" | "rejected" | "on_hold";
  visibleToMembers: boolean;
}

export interface MoveDealDialogProps {
  dealId: string;
  companyName: string;
  currentFolderId: string;
  folders: MoveFolderOption[];
  rejectionReasons: string[];
  buttonSize?: "sm" | "default";
  buttonVariant?: "outline" | "default";
  initialFolderId?: string;
  triggerLabel?: string;
  clearEmailParamOnMove?: boolean;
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
    refresh: string;
    connectionError: string;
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
  buttonVariant = "outline",
  initialFolderId = "",
  triggerLabel,
  clearEmailParamOnMove = false,
  labels,
}: MoveDealDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const folderSelectId = useId();
  const reasonSelectId = useId();

  const [selectedFolderId, setSelectedFolderId] = useState(initialFolderId);
  const [selectedReason, setSelectedReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<DealActionErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  const targetFolders = folders.filter((f) => f.id !== currentFolderId);
  const selectedFolder = targetFolders.find((f) => f.id === selectedFolderId) ?? null;
  const isRejectedTarget = selectedFolder?.type === "rejected";
  const showsMembersWarning = Boolean(selectedFolder?.visibleToMembers);

  function openDialog() {
    const validInitial =
      initialFolderId && targetFolders.some((f) => f.id === initialFolderId)
        ? initialFolderId
        : "";
    setSelectedFolderId(validInitial);
    setSelectedReason("");
    setError(null);
    setErrorCode(null);
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function handleRefresh() {
    closeDialog();
    router.refresh();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await moveDealAction(null, formData);
        if (result.ok) {
          setError(null);
          setErrorCode(null);
          dialogRef.current?.close();
          if (result.stageEmailTemplate) {
            router.push(
              `/deals/${dealId}?email=${encodeURIComponent(result.stageEmailTemplate)}`
            );
          } else if (clearEmailParamOnMove) {
            router.replace(`/deals/${dealId}`);
          }
        } else {
          setError(result.error ?? null);
          setErrorCode(result.code ?? null);
        }
      } catch {
        setError(labels.connectionError);
        setErrorCode(null);
      }
    });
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
          buttonVariants({ variant: buttonVariant, size: buttonSize }),
          buttonSize === "sm" ? "h-8 px-2.5" : "min-h-9 px-3",
          "cursor-pointer"
        )}
      >
        {triggerLabel ?? labels.trigger}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto w-[min(92vw,28rem)] rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl"
      >
        <h1 id={titleId} className="text-lg font-semibold tracking-tight">
          {labels.title.replace("{company}", companyName)}
        </h1>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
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
                setError(null);
                setErrorCode(null);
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
                onChange={(e) => {
                  setSelectedReason(e.target.value);
                  setError(null);
                  setErrorCode(null);
                }}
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

          {error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
              <p className="font-medium text-destructive">{error}</p>
              {errorCode === "conflict" ? (
                <button
                  type="button"
                  onClick={handleRefresh}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "h-8 cursor-pointer px-3"
                  )}
                >
                  {labels.refresh}
                </button>
              ) : null}
            </div>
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
