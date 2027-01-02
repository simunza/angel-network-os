import { describe, expect, it } from "vitest";
import {
  ForbiddenError,
  authorize,
  can,
  canSeeFounderContact,
  type Actor,
} from "@/lib/permissions";

const NET_A = "00000000-0000-4000-8000-000000000001";
const NET_B = "00000000-0000-4000-8000-000000000002";
const COMM_PIPE = "00000000-0000-4000-8000-000000000010";
const COMM_INV = "00000000-0000-4000-8000-000000000011";
const COMP_1 = "00000000-0000-4000-8000-000000000020";

const admin: Actor = {
  id: "u-admin",
  networkId: NET_A,
  role: "admin",
  status: "active",
  committeeIds: [],
  portfolioCompanyIds: [],
  investedCompanyIds: [],
};

const analyst: Actor = {
  id: "u-analyst",
  networkId: NET_A,
  role: "analyst",
  status: "active",
  committeeIds: [],
  portfolioCompanyIds: [],
  investedCompanyIds: [],
};

const committeeMember: Actor = {
  id: "u-cm",
  networkId: NET_A,
  role: "member",
  status: "active",
  committeeIds: [COMM_PIPE],
  portfolioCompanyIds: [],
  investedCompanyIds: [COMP_1],
};

const regularMember: Actor = {
  id: "u-mem",
  networkId: NET_A,
  role: "member",
  status: "active",
  committeeIds: [],
  portfolioCompanyIds: [],
  investedCompanyIds: [],
};

const portfolioUser: Actor = {
  id: "u-pc",
  networkId: NET_A,
  role: "portfolio_company",
  status: "active",
  committeeIds: [],
  portfolioCompanyIds: [COMP_1],
  investedCompanyIds: [],
};

describe("RBAC permissions", () => {
  it("denies all actions across different networks or inactive users", () => {
    expect(can(admin, "pipeline.view", { networkId: NET_B })).toBe(false);
    expect(
      can({ ...admin, status: "disabled" }, "pipeline.view", { networkId: NET_A })
    ).toBe(false);
    expect(() =>
      authorize(admin, "pipeline.view", { networkId: NET_B })
    ).toThrow(ForbiddenError);
  });

  it("enforces pipeline, move, reject, assign, and admin actions", () => {
    expect(can(admin, "pipeline.view", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "pipeline.view", { networkId: NET_A })).toBe(true);
    expect(can(committeeMember, "pipeline.view", { networkId: NET_A })).toBe(false);

    expect(can(analyst, "deal.move", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "deal.reject", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "deal.assign_analyst", { networkId: NET_A })).toBe(false);
    expect(can(admin, "deal.assign_analyst", { networkId: NET_A })).toBe(true);

    expect(can(admin, "import.csv", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "import.csv", { networkId: NET_A })).toBe(false);
    expect(can(admin, "audit.read", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "audit.read", { networkId: NET_A })).toBe(false);
  });

  it("enforces committee visibility, history, founder contact hiding, and member deck-only rule", () => {
    const pipelineDeal = {
      networkId: NET_A,
      folderCommitteeId: COMM_PIPE,
      visibleToMembers: false,
      reviewedCommitteeIds: [COMM_PIPE],
    };
    const historicalDeal = {
      networkId: NET_A,
      folderCommitteeId: COMM_INV,
      visibleToMembers: false,
      reviewedCommitteeIds: [COMM_PIPE],
    };
    const visibleDeal = {
      networkId: NET_A,
      folderCommitteeId: COMM_INV,
      visibleToMembers: true,
      reviewedCommitteeIds: [],
    };

    expect(can(committeeMember, "deal.view", pipelineDeal)).toBe(true);
    expect(can(committeeMember, "deal.view", historicalDeal)).toBe(true);
    expect(can(regularMember, "deal.view", pipelineDeal)).toBe(false);
    expect(can(regularMember, "deal.view", visibleDeal)).toBe(true);

    expect(
      can(regularMember, "document.view", { ...visibleDeal, documentKind: "deck" })
    ).toBe(true);
    expect(
      can(regularMember, "document.view", { ...visibleDeal, documentKind: "financials" })
    ).toBe(false);
    expect(
      can(committeeMember, "document.view", {
        ...pipelineDeal,
        documentKind: "financials",
        documentAccess: "open",
      })
    ).toBe(true);
    for (const documentAccess of ["unanswered", "conflict", undefined] as const) {
      const financials = {
        ...pipelineDeal,
        documentKind: "financials" as const,
        documentAccess,
      };
      expect(can(committeeMember, "document.view", financials)).toBe(false);
      expect(can(analyst, "document.view", financials)).toBe(true);
    }

    expect(canSeeFounderContact(admin, NET_A)).toBe(true);
    expect(canSeeFounderContact(analyst, NET_A)).toBe(true);
    expect(canSeeFounderContact(committeeMember, NET_A)).toBe(false);

    // Notes: read vs add (historical committee access is read-only)
    expect(can(admin, "deal.note_add", historicalDeal)).toBe(true);
    expect(can(analyst, "deal.note_add", historicalDeal)).toBe(true);
    expect(can(committeeMember, "deal.note", pipelineDeal)).toBe(true);
    expect(can(committeeMember, "deal.note_add", pipelineDeal)).toBe(true);
    expect(can(committeeMember, "deal.note", historicalDeal)).toBe(true);
    expect(can(committeeMember, "deal.note_add", historicalDeal)).toBe(false);
    expect(can(regularMember, "deal.note", visibleDeal)).toBe(false);
    expect(can(regularMember, "deal.note_add", visibleDeal)).toBe(false);

    // Timeline: staff only
    expect(can(admin, "deal.timeline_read", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "deal.timeline_read", { networkId: NET_A })).toBe(true);
    expect(can(committeeMember, "deal.timeline_read", { networkId: NET_A })).toBe(
      false
    );
    expect(can(regularMember, "deal.timeline_read", { networkId: NET_A })).toBe(
      false
    );
    expect(can(portfolioUser, "deal.timeline_read", { networkId: NET_A })).toBe(
      false
    );
  });

  it("enforces voting, conflict, individual vote secrecy, and template restrictions", () => {
    const openReview = {
      networkId: NET_A,
      committeeId: COMM_PIPE,
      reviewStatus: "open" as const,
      hasConflict: false,
    };

    expect(can(admin, "review.manage", { networkId: NET_A })).toBe(true);
    expect(can(analyst, "review.manage", { networkId: NET_A })).toBe(true);

    expect(can(committeeMember, "review.vote", openReview)).toBe(true);
    expect(
      can(committeeMember, "review.vote", { ...openReview, hasConflict: true })
    ).toBe(false);
    expect(
      can(committeeMember, "review.vote", { ...openReview, reviewStatus: "closed" })
    ).toBe(false);
    expect(can(admin, "review.vote", openReview)).toBe(false);

    // Access to the deal through another committee isn't a seat on this one.
    const elsewhere = {
      ...openReview,
      committeeId: COMM_INV,
      folderCommitteeId: COMM_PIPE,
      reviewedCommitteeIds: [COMM_PIPE],
    };
    expect(can(committeeMember, "review.vote", elsewhere)).toBe(false);
    expect(can(committeeMember, "review.declare_conflict", elsewhere)).toBe(false);

    // A declared conflict hides votes and notes on the whole deal.
    const conflicted = {
      ...openReview,
      reviewStatus: "closed" as const,
      folderCommitteeId: COMM_PIPE,
      conflictedOnDeal: true,
    };
    for (const action of ["review.votes_read", "deal.note", "deal.note_add"] as const) {
      expect(can(committeeMember, action, conflicted)).toBe(false);
      expect(
        can(committeeMember, action, { ...conflicted, conflictedOnDeal: false })
      ).toBe(true);
    }

    const staffStage = { networkId: NET_A, folderCommitteeId: null };
    expect(can(analyst, "review.decide_as_staff", staffStage)).toBe(true);
    expect(can(committeeMember, "review.decide_as_staff", staffStage)).toBe(false);
    expect(can(analyst, "review.decide_as_staff", { networkId: NET_A })).toBe(false);
    expect(can(committeeMember, "review.room", { networkId: NET_A })).toBe(true);
    expect(can(regularMember, "review.room", { networkId: NET_A })).toBe(false);

    expect(can(admin, "review.votes_read", openReview)).toBe(false);
    expect(
      can(admin, "review.votes_read", { ...openReview, reviewStatus: "closed" })
    ).toBe(true);
    expect(
      can(admin, "review.votes_read", { ...openReview, reviewStatus: "decided" })
    ).toBe(true);
    expect(
      can(admin, "review.votes_read", { ...openReview, reviewStatus: "cancelled" })
    ).toBe(false);
    expect(can(committeeMember, "review.conflicts_read", openReview)).toBe(true);

    expect(
      can(analyst, "deal.email", { networkId: NET_A, templateKey: "shortlisted" })
    ).toBe(true);
    expect(
      can(analyst, "deal.email", { networkId: NET_A, templateKey: "invested" })
    ).toBe(false);
    expect(
      can(admin, "deal.email", { networkId: NET_A, templateKey: "invested" })
    ).toBe(true);
  });

  it("enforces profile vs thesis, soft-circles, and portfolio reporting rules", () => {
    expect(can(admin, "profile.edit_own", { networkId: NET_A })).toBe(true);
    expect(can(admin, "thesis.edit_own", { networkId: NET_A })).toBe(false);
    expect(can(analyst, "thesis.edit_own", { networkId: NET_A })).toBe(false);
    expect(can(regularMember, "thesis.edit_own", { networkId: NET_A })).toBe(true);

    expect(
      can(regularMember, "deal.soft_circle", {
        networkId: NET_A,
        visibleToMembers: true,
      })
    ).toBe(true);
    expect(
      can(admin, "deal.soft_circle", { networkId: NET_A, visibleToMembers: true })
    ).toBe(false);

    expect(
      can(committeeMember, "portfolio.reports_read", {
        networkId: NET_A,
        portfolioCompanyId: COMP_1,
      })
    ).toBe(true);
    expect(
      can(regularMember, "portfolio.reports_read", {
        networkId: NET_A,
        portfolioCompanyId: COMP_1,
      })
    ).toBe(false);
    expect(
      can(portfolioUser, "portfolio.report_submit", {
        networkId: NET_A,
        portfolioCompanyId: COMP_1,
      })
    ).toBe(true);
    expect(
      can(portfolioUser, "portfolio.list", { networkId: NET_A })
    ).toBe(false);
  });
});
