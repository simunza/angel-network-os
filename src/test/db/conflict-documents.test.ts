import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, getSql } from "@/db";
import { networkSettings } from "@/db/schema";
import { getDeal } from "@/lib/deals/detail";
import {
  getDealDocumentForViewer,
  openDealDocument,
} from "@/lib/deals/document-open";
import { resetEnvCache } from "@/lib/env";
import type { Actor } from "@/lib/permissions";
import { cancelReview, declareConflict } from "@/lib/reviews/actions";
import { parseNetworkSettings } from "@/lib/settings/schema";
import {
  createTestDeal,
  createTestDocument,
  createTestReview,
  createTestUser,
  createTestWorld,
} from "./helpers";

beforeAll(() => {
  process.env.STORAGE_ENDPOINT ??= "http://127.0.0.1:9000";
  process.env.STORAGE_BUCKET ??= "test-bucket";
  process.env.STORAGE_ACCESS_KEY_ID ??= "test-access-key";
  process.env.STORAGE_SECRET_ACCESS_KEY ??= "test-secret-key";
  resetEnvCache();
});
afterAll(() => getSql().end());

async function setUp(slug: string, options: { visible?: boolean } = {}) {
  const world = await createTestWorld(slug);
  const networkId = world.network.id;
  const user = (name: string, role: "admin" | "member", committeeIds: string[] = []) =>
    createTestUser(networkId, `${name}-${slug}@example.org`, role, {
      committeeIds,
    }).then((u) => u.actor);
  const [admin, ann, angel] = await Promise.all([
    user("admin", "admin"),
    user("ann", "member", [world.pipeline.id]),
    user("angel", "member"),
  ]);
  const folder = options.visible ? world.visibleFolder : world.committeeFolder;
  const deal = await createTestDeal(networkId, folder.id, "Acme");
  const deck = await createTestDocument(networkId, deal.id, "deck", `${slug}-deck.pdf`);
  const financials = await createTestDocument(networkId, deal.id, "financials", `${slug}-fin.pdf`);

  /** What this person gets from each of the three ways to reach a document. */
  const sees = async (actor: Actor) => {
    const page = await getDeal(actor, deal.id);
    const listed = page!.documents.map((d) => d.kind).sort();
    for (const doc of [deck, financials]) {
      const allowed = listed.includes(doc.kind);
      expect((await openDealDocument(actor, doc.id)) !== null).toBe(allowed);
      expect((await getDealDocumentForViewer(actor, deal.id, doc.id)) !== null).toBe(allowed);
    }
    return { listed, heldBack: page!.documentsHeldBack };
  };
  return { world, networkId, admin, ann, angel, deal, sees };
}

const ALL = { listed: ["deck", "financials"], heldBack: null };

describe("documents and conflicts of interest", () => {
  it("opens documents to a committee member only after they declare no conflict", async () => {
    const s = await setUp("cd-flow");
    expect(await s.sees(s.ann)).toEqual({ listed: [], heldBack: "unanswered" });
    const review = await createTestReview(s.deal, s.world.pipeline.id);
    expect(await s.sees(s.ann)).toEqual({ listed: [], heldBack: "unanswered" });
    await declareConflict(s.ann, { reviewId: review.id, hasConflict: false });
    expect(await s.sees(s.ann)).toEqual(ALL);
    await declareConflict(s.ann, { reviewId: review.id, hasConflict: true, details: "Competitor" });
    expect(await s.sees(s.ann)).toEqual({ listed: [], heldBack: "conflict" });
    expect(await s.sees(s.admin)).toEqual(ALL);
  });

  it("hides even the deck from a conflicted member on a stage that all members see", async () => {
    const s = await setUp("cd-visible", { visible: true });
    expect(await s.sees(s.ann)).toEqual({ listed: ["deck"], heldBack: "unanswered" });
    const review = await createTestReview(s.deal, s.world.pipeline.id);
    await declareConflict(s.ann, { reviewId: review.id, hasConflict: true, details: "Competitor" });
    expect(await s.sees(s.ann)).toEqual({ listed: [], heldBack: "conflict" });
    expect(await s.sees(s.angel)).toEqual({ listed: ["deck"], heldBack: null });
  });

  it("asks again after a cancelled vote", async () => {
    const s = await setUp("cd-cancel");
    const review = await createTestReview(s.deal, s.world.pipeline.id, [s.ann]);
    expect(await s.sees(s.ann)).toEqual(ALL);
    await cancelReview(s.admin, { reviewId: review.id });
    expect(await s.sees(s.ann)).toEqual({ listed: [], heldBack: "unanswered" });
  });

  it("holds nothing back in a network that switches the rule off, and only there", async () => {
    const off = await setUp("cd-off");
    const on = await setUp("cd-on");
    await db
      .update(networkSettings)
      .set({ settings: parseNetworkSettings({ reviews: { conflictBlocksDocuments: false } }) })
      .where(eq(networkSettings.networkId, off.networkId));
    const review = await createTestReview(off.deal, off.world.pipeline.id);
    expect(await off.sees(off.ann)).toEqual(ALL);
    await declareConflict(off.ann, { reviewId: review.id, hasConflict: true, details: "Competitor" });
    expect(await off.sees(off.ann)).toEqual(ALL);
    expect(await on.sees(on.ann)).toEqual({ listed: [], heldBack: "unanswered" });
  });
});
