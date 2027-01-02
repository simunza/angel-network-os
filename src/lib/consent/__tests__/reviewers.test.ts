import { expect, it } from "vitest";
import { formatReviewers } from "@/lib/consent/reviewers";

it("names the committees that see an application, or staff when there are none", () => {
  expect(formatReviewers([], "en")).toBe("staff");
  expect(formatReviewers(["Pipeline Committee"], "en")).toBe("Pipeline Committee");
  expect(formatReviewers(["Pipeline Committee", "Investment Committee"], "en")).toBe(
    "Pipeline Committee and Investment Committee"
  );
});
