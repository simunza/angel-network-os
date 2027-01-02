"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { assignDealAction } from "@/app/deals/actions";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AssignDealFormProps {
  dealId: string;
  currentAssigneeId: string | null;
  assignees: Array<{ id: string; name: string }>;
  labels: {
    label: string;
    unassigned: string;
    save: string;
    saving: string;
    connectionError: string;
  };
}

export function AssignDealForm({
  dealId,
  currentAssigneeId,
  assignees,
  labels,
}: AssignDealFormProps) {
  const selectId = useId();
  const [assigneeId, setAssigneeId] = useState(currentAssigneeId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await assignDealAction(null, formData);
        if (result.ok) {
          setError(null);
          setMessage(result.message ?? null);
        } else {
          setError(result.error ?? null);
          setMessage(null);
        }
      } catch {
        setError(labels.connectionError);
        setMessage(null);
      }
    });
  }

  return (
    <form
      key={currentAssigneeId ?? "unassigned"}
      onSubmit={handleSubmit}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="dealId" value={dealId} />
      <label
        htmlFor={selectId}
        className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
      >
        {labels.label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={selectId}
          name="assigneeId"
          value={assigneeId}
          onChange={(e) => {
            setAssigneeId(e.target.value);
            setError(null);
            setMessage(null);
          }}
          className="h-9 min-w-44 flex-1 rounded-lg border border-input bg-background px-2.5 py-1 text-sm text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">{labels.unassigned}</option>
          {assignees.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={isPending}
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
            "h-9 cursor-pointer px-4"
          )}
        >
          {isPending ? labels.saving : labels.save}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="text-xs font-medium text-muted-foreground">
          {message}
        </p>
      ) : null}
    </form>
  );
}
