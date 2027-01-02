import { afterAll, expect, it } from "vitest";
import { db, getSql } from "@/db";
import { loadReviewerNames } from "@/lib/consent/reviewers";
import { createTestCommittee, createTestFolder, createTestNetwork } from "./helpers";

afterAll(() => getSql().end());

it("names only this network's committees that own a stage", async () => {
  const a = await createTestNetwork("names-a");
  const b = await createTestNetwork("names-b");
  const linked = await createTestCommittee(a.id, "Linked");
  await createTestCommittee(a.id, "Idle");
  await createTestFolder(a.id, "One", "working", { committeeId: linked.id });
  await createTestFolder(a.id, "Two", "working", { committeeId: linked.id });
  expect(await loadReviewerNames(db, a.id)).toEqual(["Linked"]);
  expect(await loadReviewerNames(db, b.id)).toEqual([]);
});
