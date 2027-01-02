import { describe, expect, it } from "vitest";
import { leadingDecision, suggestedStage } from "../outcome";

describe("leadingDecision", () => {
  it("finds the decision with the most votes, and no leader in a tie", () => {
    expect(leadingDecision(["proceed", "proceed", "reject"])).toBe("proceed");
    expect(leadingDecision(["hold"])).toBe("hold");
    expect(leadingDecision(["proceed", "reject"])).toBeNull();
    expect(leadingDecision([])).toBeNull();
  });
});

describe("suggestedStage", () => {
  const stages = [
    { id: "inbox", type: "inbox" as const },
    { id: "screen", type: "working" as const },
    { id: "hold", type: "on_hold" as const },
    { id: "pitch", type: "working" as const },
    { id: "invested", type: "invested" as const },
    { id: "rejected", type: "rejected" as const },
  ];
  it("follows the network's own order", () => {
    expect(suggestedStage(stages, "screen", "proceed")).toBe("pitch");
    expect(suggestedStage(stages, "pitch", "proceed")).toBe("invested");
    expect(suggestedStage(stages, "screen", "hold")).toBe("hold");
    expect(suggestedStage(stages, "screen", "reject")).toBe("rejected");
  });
  it("suggests nothing when the network has no such stage", () => {
    expect(suggestedStage(stages.slice(0, 2), "screen", "hold")).toBeNull();
    expect(suggestedStage(stages.slice(0, 2), "screen", "proceed")).toBeNull();
  });
});
