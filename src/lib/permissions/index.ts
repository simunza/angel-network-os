export type UserRole = "admin" | "analyst" | "member" | "portfolio_company";
export type UserStatus = "invited" | "active" | "disabled";
export type ReviewStatus = "open" | "closed" | "decided" | "cancelled";
export type DocumentKind = "deck" | "financials" | "diligence" | "report" | "other";

export interface Actor {
  id: string;
  networkId: string;
  role: UserRole;
  status: UserStatus;
  committeeIds: string[];
  portfolioCompanyIds: string[];
  investedCompanyIds: string[];
}

export type PermissionAction =
  | "pipeline.view"
  | "deal.view"
  | "document.view"
  | "deal.move"
  | "deal.reject"
  | "deal.assign_analyst"
  | "deal.note"
  | "deal.note_add"
  | "deal.timeline_read"
  | "deal.email"
  | "review.manage"
  | "review.decide_as_staff"
  | "review.waiting_read"
  | "review.room"
  | "review.declare_conflict"
  | "review.vote"
  | "review.conflicts_read"
  | "review.votes_read"
  | "review.vote_count_read"
  | "review.export_decision"
  | "deal.soft_circle"
  | "deal.soft_circle_total_read"
  | "deal.soft_circle_details_read"
  | "deal.syndicate_lead_flag"
  | "deal.matches_alert"
  | "profile.edit_own"
  | "thesis.edit_own"
  | "portfolio.list"
  | "portfolio.reports_read"
  | "portfolio.report_submit"
  | "users.manage"
  | "import.csv"
  | "settings.manage"
  | "audit.read";

export interface PermissionResource {
  networkId: string;
  folderCommitteeId?: string | null;
  reviewedCommitteeIds?: string[];
  visibleToMembers?: boolean;
  documentKind?: DocumentKind;
  templateKey?: string | null;
  committeeId?: string | null;
  reviewStatus?: ReviewStatus;
  /** The actor's own answer in this review. Undefined when not answered. */
  hasConflict?: boolean;
  /**
   * What the conflict rule says about this deal's documents, for committee
   * members. Missing means "unanswered", so a caller that forgets it is refused.
   */
  documentAccess?: "open" | "unanswered" | "conflict";
  /** The actor has declared a conflict in any review of this deal. */
  conflictedOnDeal?: boolean;
  portfolioCompanyId?: string | null;
}

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to perform this action") {
    super(message);
    this.name = "ForbiddenError";
  }
}

function hasCommitteeAccess(actor: Actor, resource: PermissionResource): boolean {
  if (actor.committeeIds.length === 0) return false;
  if (
    resource.folderCommitteeId &&
    actor.committeeIds.includes(resource.folderCommitteeId)
  ) {
    return true;
  }
  if (
    resource.committeeId &&
    actor.committeeIds.includes(resource.committeeId)
  ) {
    return true;
  }
  if (
    resource.reviewedCommitteeIds &&
    resource.reviewedCommitteeIds.some((id) => actor.committeeIds.includes(id))
  ) {
    return true;
  }
  return false;
}

/** Voting needs a seat on the committee that runs this review, not on another. */
function sitsOnReviewingCommittee(
  actor: Actor,
  resource: PermissionResource
): boolean {
  return Boolean(
    resource.committeeId && actor.committeeIds.includes(resource.committeeId)
  );
}

function isDealVisibleToActor(
  actor: Actor,
  resource: PermissionResource
): boolean {
  if (actor.role === "admin" || actor.role === "analyst") return true;
  if (actor.role !== "member") return false;
  if (resource.visibleToMembers) return true;
  return hasCommitteeAccess(actor, resource);
}

export function canSeeFounderContact(actor: Actor, networkId: string): boolean {
  if (actor.status !== "active" || actor.networkId !== networkId) return false;
  return actor.role === "admin" || actor.role === "analyst";
}

export function can(
  actor: Actor | null | undefined,
  action: PermissionAction,
  resource: PermissionResource
): boolean {
  if (!actor) return false;
  if (actor.status !== "active") return false;
  if (actor.networkId !== resource.networkId) return false;

  const isStaff = actor.role === "admin" || actor.role === "analyst";
  const isMember = actor.role === "member";
  const isAdmin = actor.role === "admin";
  const isPortfolio = actor.role === "portfolio_company";

  switch (action) {
    case "pipeline.view":
    case "deal.move":
    case "deal.reject":
    case "deal.timeline_read":
    case "review.export_decision":
    case "review.manage":
    case "review.waiting_read":
      return isStaff;

    case "review.room":
      return isStaff || (isMember && actor.committeeIds.length > 0);

    // Only for a stage that no committee owns.
    case "review.decide_as_staff":
      return isStaff && resource.folderCommitteeId === null;

    case "deal.assign_analyst":
    case "deal.syndicate_lead_flag":
    case "deal.matches_alert":
    case "users.manage":
    case "import.csv":
    case "settings.manage":
    case "audit.read":
      return isAdmin;

    case "deal.view":
      return isDealVisibleToActor(actor, resource);

    case "document.view": {
      if (isStaff) return true;
      if (!isMember) return false;
      if (resource.documentAccess === "conflict") return false;
      if (
        resource.documentAccess === "open" &&
        hasCommitteeAccess(actor, resource)
      ) {
        return true;
      }
      if (resource.visibleToMembers) {
        return resource.documentKind === "deck";
      }
      return false;
    }

    case "deal.note":
      return (
        isStaff ||
        (isMember &&
          !resource.conflictedOnDeal &&
          hasCommitteeAccess(actor, resource))
      );

    case "deal.note_add":
      return (
        isStaff ||
        (isMember &&
          !resource.conflictedOnDeal &&
          Boolean(
            resource.folderCommitteeId &&
              actor.committeeIds.includes(resource.folderCommitteeId)
          ))
      );

    case "deal.email": {
      if (!isStaff) return false;
      if (resource.templateKey === "invested") return isAdmin;
      return true;
    }

    case "review.declare_conflict":
      return (
        isMember &&
        sitsOnReviewingCommittee(actor, resource) &&
        resource.reviewStatus === "open"
      );

    case "review.vote":
      return (
        isMember &&
        sitsOnReviewingCommittee(actor, resource) &&
        resource.reviewStatus === "open" &&
        resource.hasConflict === false
      );

    case "review.conflicts_read":
    case "review.vote_count_read":
      return isStaff || (isMember && hasCommitteeAccess(actor, resource));

    case "review.votes_read": {
      if (
        resource.reviewStatus !== "closed" &&
        resource.reviewStatus !== "decided"
      ) {
        return false;
      }
      return (
        isStaff ||
        (isMember &&
          !resource.conflictedOnDeal &&
          hasCommitteeAccess(actor, resource))
      );
    }

    case "deal.soft_circle":
      return isMember && Boolean(resource.visibleToMembers);

    case "deal.soft_circle_total_read":
    case "deal.soft_circle_details_read":
      return isStaff || (isMember && Boolean(resource.visibleToMembers));

    case "profile.edit_own":
      return isStaff || isMember;

    case "thesis.edit_own":
      return isMember;

    case "portfolio.list":
      return isStaff || isMember;

    case "portfolio.reports_read": {
      if (isStaff) return true;
      if (!resource.portfolioCompanyId) return false;
      if (isMember) {
        return actor.investedCompanyIds.includes(resource.portfolioCompanyId);
      }
      if (isPortfolio) {
        return actor.portfolioCompanyIds.includes(resource.portfolioCompanyId);
      }
      return false;
    }

    case "portfolio.report_submit":
      return (
        isPortfolio &&
        Boolean(resource.portfolioCompanyId) &&
        actor.portfolioCompanyIds.includes(resource.portfolioCompanyId!)
      );

    default:
      return false;
  }
}

export function authorize(
  actor: Actor | null | undefined,
  action: PermissionAction,
  resource: PermissionResource
): Actor {
  if (!actor) {
    throw new UnauthorizedError();
  }
  if (!can(actor, action, resource)) {
    throw new ForbiddenError();
  }
  return actor;
}
