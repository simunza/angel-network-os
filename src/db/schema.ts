import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { NetworkSettings } from "@/lib/settings/schema";

export interface ScorecardCriterion {
  key: string;
  label: string;
  description: string;
}

export const userRoleEnum = pgEnum("user_role", [
  "admin",
  "analyst",
  "member",
  "portfolio_company",
]);

export const userStatusEnum = pgEnum("user_status", [
  "invited",
  "active",
  "disabled",
]);

export const folderTypeEnum = pgEnum("folder_type", [
  "inbox",
  "working",
  "invested",
  "rejected",
  "on_hold",
]);

export const dealSourceEnum = pgEnum("deal_source", [
  "form",
  "import",
  "manual",
]);

export const documentKindEnum = pgEnum("document_kind", [
  "deck",
  "financials",
  "diligence",
  "report",
  "other",
]);

export const messageStatusEnum = pgEnum("message_status", [
  "queued",
  "sent",
  "failed",
]);

export const reviewStatusEnum = pgEnum("review_status", [
  "open",
  // Voting is over and the votes are visible. Staff still have to decide.
  "closed",
  "decided",
  "cancelled",
]);

export const voteDecisionEnum = pgEnum("vote_decision", [
  "proceed",
  "hold",
  "reject",
]);

export const portfolioStatusEnum = pgEnum("portfolio_status", [
  "active",
  "exited",
  "written_off",
]);

export const networks = pgTable("networks", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * One row per email address, owned by Better Auth. It has no network_id,
 * because one person can belong to several networks. Only src/lib/auth reads it.
 */
export const authUsers = pgTable("auth_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  // Better Auth requires a name. It stays empty: names belong to a network.
  name: text("name").notNull().default(""),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    authUserId: uuid("auth_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "restrict" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: userRoleEnum("role").notNull(),
    status: userStatusEnum("status").notNull().default("invited"),
    phone: text("phone"),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("users_network_email_idx").on(table.networkId, table.email),
    unique("users_network_auth_user_key").on(table.networkId, table.authUserId),
  ]
);

export const networkSettings = pgTable("network_settings", {
  networkId: uuid("network_id")
    .primaryKey()
    .references(() => networks.id, { onDelete: "cascade" }),
  settings: jsonb("settings").$type<NetworkSettings>().notNull(),
  consentText: text("consent_text").notNull(),
  consentVersion: integer("consent_version").notNull().default(1),
  updatedBy: uuid("updated_by").references((): AnyPgColumn => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/** One row per session. Better Auth owns it; the session belongs to one network. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id").notNull(),
    authUserId: uuid("auth_user_id").notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    // A session can't exist without a membership in its network.
    foreignKey({
      name: "sessions_membership_fk",
      columns: [table.networkId, table.authUserId],
      foreignColumns: [users.networkId, users.authUserId],
    }).onDelete("cascade"),
  ]
);

/** Required by Better Auth. Magic links don't use it, so it stays empty. */
export const authAccounts = pgTable("auth_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/** Pending sign-in links. Better Auth deletes a row when its link is used. */
export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("auth_verifications_identifier_idx").on(table.identifier)]
);

export const committees = pgTable(
  "committees",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("committees_network_name_idx").on(table.networkId, table.name),
  ]
);

export const committeeMembers = pgTable(
  "committee_members",
  {
    committeeId: uuid("committee_id")
      .notNull()
      .references(() => committees.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    isChair: boolean("is_chair").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.committeeId, table.userId] })]
);

export const folders = pgTable(
  "folders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    type: folderTypeEnum("type").notNull(),
    // Who decides this stage: a committee, or staff when it is null.
    committeeId: uuid("committee_id").references(() => committees.id, {
      onDelete: "restrict",
    }),
    // Empty means that this stage has no scorecard.
    scorecardCriteria: jsonb("scorecard_criteria")
      .$type<ScorecardCriterion[]>()
      .notNull()
      .default([]),
    visibleToMembers: boolean("visible_to_members").notNull().default(false),
    stageEmailTemplate: text("stage_email_template"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("folders_network_name_idx").on(table.networkId, table.name),
    check(
      "folders_committee_only_on_working",
      sql`${table.committeeId} IS NULL OR ${table.type} = 'working'`
    ),
  ]
);

export const deals = pgTable("deals", {
  id: uuid("id").defaultRandom().primaryKey(),
  networkId: uuid("network_id")
    .notNull()
    .references(() => networks.id, { onDelete: "cascade" }),
  folderId: uuid("folder_id")
    .notNull()
    .references(() => folders.id, { onDelete: "restrict" }),
  companyName: text("company_name").notNull(),
  founderName: text("founder_name").notNull(),
  founderEmail: text("founder_email").notNull(),
  founderPhone: text("founder_phone"),
  country: char("country", { length: 2 }).notNull(),
  city: text("city"),
  sector: text("sector").notNull(),
  stage: text("stage").notNull(),
  askAmount: numeric("ask_amount", { precision: 14, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }).notNull(),
  instrument: text("instrument").notNull(),
  summary: text("summary").notNull(),
  assignedTo: uuid("assigned_to").references(() => users.id, {
    onDelete: "set null",
  }),
  rejectionReason: text("rejection_reason"),
  syndicateLeadId: uuid("syndicate_lead_id").references(() => users.id, {
    onDelete: "set null",
  }),
  consentVersion: integer("consent_version"),
  consentedAt: timestamp("consented_at", { withTimezone: true }),
  source: dealSourceEnum("source").notNull().default("form"),
  folderChangedAt: timestamp("folder_changed_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const portfolioCompanies = pgTable(
  "portfolio_companies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id").references(() => deals.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    sector: text("sector").notNull().default("Other"),
    instrument: text("instrument").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    investedOn: date("invested_on").notNull(),
    status: portfolioStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("portfolio_companies_network_name_idx").on(
      table.networkId,
      table.name
    ),
  ]
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    portfolioCompanyId: uuid("portfolio_company_id")
      .notNull()
      .references(() => portfolioCompanies.id, { onDelete: "cascade" }),
    periodLabel: text("period_label").notNull(),
    periodEnd: date("period_end").notNull(),
    dueOn: date("due_on").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedBy: uuid("submitted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    kpis: jsonb("kpis").$type<Record<string, string | number | null>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("reports_company_period_idx").on(
      table.portfolioCompanyId,
      table.periodLabel
    ),
  ]
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id").references(() => deals.id, {
      onDelete: "cascade",
    }),
    reportId: uuid("report_id").references(() => reports.id, {
      onDelete: "cascade",
    }),
    kind: documentKindEnum("kind").notNull(),
    storageKey: text("storage_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "documents_exactly_one_parent",
      sql`(${table.dealId} IS NOT NULL AND ${table.reportId} IS NULL) OR (${table.dealId} IS NULL AND ${table.reportId} IS NOT NULL)`
    ),
  ]
);

export const notes = pgTable("notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  networkId: uuid("network_id")
    .notNull()
    .references(() => networks.id, { onDelete: "cascade" }),
  dealId: uuid("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  folderId: uuid("folder_id")
    .notNull()
    .references(() => folders.id, { onDelete: "restrict" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const emailTemplates = pgTable(
  "email_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    locale: text("locale").notNull().default("en"),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("email_templates_network_key_locale_idx").on(
      table.networkId,
      table.key,
      table.locale
    ),
  ]
);

export const messages = pgTable("messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  networkId: uuid("network_id")
    .notNull()
    .references(() => networks.id, { onDelete: "cascade" }),
  dealId: uuid("deal_id").references(() => deals.id, { onDelete: "cascade" }),
  templateKey: text("template_key"),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  sentBy: uuid("sent_by").references(() => users.id, { onDelete: "set null" }),
  providerId: text("provider_id"),
  status: messageStatusEnum("status").notNull().default("queued"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/** Who voted for what, frozen when voting closes. The decision is added later. */
export interface DecisionRecord {
  version: 1;
  companyName: string;
  stageName: string;
  /** Null when staff decided. */
  committeeName: string | null;
  openedAt: string;
  closedAt: string;
  closedByName: string;
  /** Null until staff record the outcome. */
  decision: {
    outcome: "proceed" | "hold" | "reject";
    note: string | null;
    decidedAt: string;
    decidedByName: string;
  } | null;
  criteria: ScorecardCriterion[];
  people: Array<{
    name: string;
    isChair: boolean;
    /** Null when this person never answered the conflict question. */
    hasConflict: boolean | null;
    conflictDetails: string | null;
    vote: {
      decision: "proceed" | "hold" | "reject";
      scores: Record<string, number>;
      comment: string | null;
    } | null;
  }>;
}

/**
 * One decision about a deal at one stage. committee_id is null when staff
 * decided without a committee vote.
 */
export const committeeReviews = pgTable(
  "committee_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    folderId: uuid("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "restrict" }),
    committeeId: uuid("committee_id").references(() => committees.id, {
      onDelete: "restrict",
    }),
    // Copied from the stage, so later edits don't change what was scored.
    scorecardCriteria: jsonb("scorecard_criteria")
      .$type<ScorecardCriterion[]>()
      .notNull(),
    status: reviewStatusEnum("status").notNull().default("open"),
    outcome: voteDecisionEnum("outcome"),
    outcomeNote: text("outcome_note"),
    decisionRecord: jsonb("decision_record").$type<DecisionRecord>(),
    openedAt: timestamp("opened_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    openedBy: uuid("opened_by").references(() => users.id, {
      onDelete: "set null",
    }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("committee_reviews_one_active_per_deal_idx")
      .on(table.dealId)
      .where(sql`${table.status} IN ('open', 'closed')`),
  ]
);

export const conflictDeclarations = pgTable(
  "conflict_declarations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => committeeReviews.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hasConflict: boolean("has_conflict").notNull(),
    details: text("details"),
    declaredAt: timestamp("declared_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("conflict_declarations_review_user_idx").on(
      table.reviewId,
      table.userId
    ),
  ]
);

export const votes = pgTable(
  "votes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => committeeReviews.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scores: jsonb("scores").$type<Record<string, number>>().notNull(),
    decision: voteDecisionEnum("decision").notNull(),
    comment: text("comment"),
    castAt: timestamp("cast_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("votes_review_user_idx").on(table.reviewId, table.userId)]
);

export const commitments = pgTable(
  "commitments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    showName: boolean("show_name").notNull().default(false),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("commitments_active_deal_user_idx")
      .on(table.dealId, table.userId)
      .where(sql`${table.withdrawnAt} IS NULL`),
  ]
);

export const memberTheses = pgTable("member_theses", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  networkId: uuid("network_id")
    .notNull()
    .references(() => networks.id, { onDelete: "cascade" }),
  sectors: text("sectors").array().notNull().default([]),
  stages: text("stages").array().notNull().default([]),
  currencies: text("currencies").array().notNull().default([]),
  ticketMin: numeric("ticket_min", { precision: 14, scale: 2 }),
  ticketMax: numeric("ticket_max", { precision: 14, scale: 2 }),
  ticketCurrency: char("ticket_currency", { length: 3 }),
  countries: text("countries").array().notNull().default([]),
  thesisText: text("thesis_text"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const portfolioInvestors = pgTable(
  "portfolio_investors",
  {
    portfolioCompanyId: uuid("portfolio_company_id")
      .notNull()
      .references(() => portfolioCompanies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.portfolioCompanyId, table.userId] }),
  ]
);

export const portfolioCompanyUsers = pgTable(
  "portfolio_company_users",
  {
    portfolioCompanyId: uuid("portfolio_company_id")
      .notNull()
      .references(() => portfolioCompanies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.portfolioCompanyId, table.userId] }),
  ]
);

export const auditLogs = pgTable("audit_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  networkId: uuid("network_id")
    .notNull()
    .references(() => networks.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => users.id, {
    onDelete: "set null",
  }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  ipAddress: inet("ip_address"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
