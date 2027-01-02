export type Decision = "proceed" | "hold" | "reject";

/** The decision with the most votes, or null for a tie or no votes. */
export function leadingDecision(decisions: Decision[]): Decision | null {
  const counts = { proceed: 0, hold: 0, reject: 0 };
  for (const decision of decisions) counts[decision] += 1;
  const ranked = (Object.keys(counts) as Decision[]).sort(
    (a, b) => counts[b] - counts[a]
  );
  return counts[ranked[0]] > counts[ranked[1]] ? ranked[0] : null;
}

interface Stage {
  id: string;
  type: "inbox" | "working" | "invested" | "rejected" | "on_hold";
}

/** The stage to offer after a decision. `stages` must be in display order. */
export function suggestedStage(
  stages: Stage[],
  currentId: string,
  outcome: Decision
): string | null {
  if (outcome === "hold") {
    return stages.find((s) => s.type === "on_hold")?.id ?? null;
  }
  if (outcome === "reject") {
    return stages.find((s) => s.type === "rejected")?.id ?? null;
  }
  const current = stages.findIndex((s) => s.id === currentId);
  if (current === -1) return null;
  return (
    stages
      .slice(current + 1)
      .find((s) => s.type === "working" || s.type === "invested")?.id ?? null
  );
}
