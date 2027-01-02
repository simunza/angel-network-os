"use client";

import { useActionState, useId } from "react";
import { assignDealAction, type ActionResult } from "@/app/deals/actions";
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
  };
}

export function AssignDealForm({
  dealId,
  currentAssigneeId,
  assignees,
  labels,
}: AssignDealFormProps) {
  const selectId = useId();
  const [state, formAction, isPending] = useActionState<ActionResult | null, FormData>(
    assignDealAction,
    null
  );

  return (
    <form
      key={currentAssigneeId ?? "unassigned"}
      action={formAction}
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
          defaultValue={currentAssigneeId ?? ""}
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
      {state?.error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {state.error}
        </p>
      ) : null}
      {state?.ok && state.message ? (
        <p role="status" className="text-xs font-medium text-muted-foreground">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
