import { db } from "@/db";
import { ensureAuthUser } from "@/lib/auth/people";
import {
  committeeMembers,
  committeeReviews,
  committees,
  conflictDeclarations,
  deals,
  documents,
  folders,
  networks,
  networkSettings,
  users,
} from "@/db/schema";
import type {
  Actor,
  DocumentKind,
  UserRole,
  UserStatus,
} from "@/lib/permissions";
import { parseNetworkSettings } from "@/lib/settings/schema";

export type TestFolderType =
  | "inbox"
  | "working"
  | "invested"
  | "rejected"
  | "on_hold";

export async function createTestNetwork(slug: string) {
  const [network] = await db
    .insert(networks)
    .values({ name: `${slug} Network`, slug })
    .returning();
  await db.insert(networkSettings).values({
    networkId: network.id,
    settings: parseNetworkSettings({
      deals: { currencies: ["ZMW", "USD", "KES"], defaultCurrency: "ZMW" },
    }),
    consentText: "Test consent text",
    consentVersion: 1,
  });
  return network;
}

export async function createTestCommittee(networkId: string, name: string) {
  const [committee] = await db
    .insert(committees)
    .values({ networkId, name, position: 0 })
    .returning();
  return committee;
}

export async function createTestFolder(
  networkId: string,
  name: string,
  type: TestFolderType,
  options: {
    position?: number;
    committeeId?: string | null;
    visibleToMembers?: boolean;
  } = {}
) {
  const [folder] = await db
    .insert(folders)
    .values({
      networkId,
      name,
      position: options.position ?? 0,
      type,
      committeeId: options.committeeId ?? null,
      visibleToMembers: options.visibleToMembers ?? false,
    })
    .returning();
  return folder;
}

/**
 * A network with the folders and committees the access tests need:
 * an inbox, a committee folder (Pipeline Committee Vote) owned by the
 * Pipeline Committee, a plain working folder, and a folder visible to
 * members.
 */
export async function createTestWorld(slug: string) {
  const network = await createTestNetwork(slug);
  const inbox = await createTestFolder(network.id, "Inbox", "inbox", {
    position: 0,
  });
  const pipeline = await createTestCommittee(
    network.id,
    "Pipeline Committee"
  );
  const committeeFolder = await createTestFolder(
    network.id,
    "Pipeline Committee Vote",
    "working",
    { position: 1, committeeId: pipeline.id }
  );
  const workingFolder = await createTestFolder(
    network.id,
    "Screening",
    "working",
    { position: 2 }
  );
  const visibleFolder = await createTestFolder(
    network.id,
    "Investment Committee",
    "working",
    { position: 3, committeeId: pipeline.id, visibleToMembers: true }
  );
  return { network, inbox, pipeline, committeeFolder, workingFolder, visibleFolder };
}

export async function createTestUser(
  networkId: string,
  email: string,
  role: UserRole,
  options: {
    status?: UserStatus;
    committeeIds?: string[];
  } = {}
): Promise<{ userId: string; actor: Actor }> {
  const committeeIds = options.committeeIds ?? [];
  const user = await db.transaction(async (tx) => {
    const authUserId = await ensureAuthUser(tx, email);
    const [created] = await tx
      .insert(users)
      .values({
        networkId,
        authUserId,
        email,
        name: `Test user ${email}`,
        role,
        status: options.status ?? "active",
      })
      .returning({ id: users.id });

    for (const committeeId of committeeIds) {
      await tx.insert(committeeMembers).values({
        committeeId,
        userId: created.id,
        networkId,
        isChair: false,
      });
    }

    return created;
  });

  const actor: Actor = {
    id: user.id,
    networkId,
    role,
    status: options.status ?? "active",
    committeeIds,
    portfolioCompanyIds: [],
    investedCompanyIds: [],
  };
  return { userId: user.id, actor };
}

export async function createTestDeal(
  networkId: string,
  folderId: string,
  companyName: string,
  overrides: {
    country?: string;
    sector?: string;
    stage?: string;
    askAmount?: string;
    currency?: string;
    instrument?: string;
    assignedTo?: string | null;
    createdAt?: Date;
  } = {}
) {
  const [deal] = await db
    .insert(deals)
    .values({
      networkId,
      folderId,
      companyName,
      founderName: "Founder Person",
      founderEmail: `${companyName
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")}@example.org`,
      founderPhone: "+260977000000",
      country: overrides.country ?? "ZM",
      sector: overrides.sector ?? "Fintech",
      stage: overrides.stage ?? "Seed",
      askAmount: overrides.askAmount ?? "10000.00",
      currency: overrides.currency ?? "USD",
      instrument: overrides.instrument ?? "SAFE",
      summary: "A fictional company for tests.",
      assignedTo: overrides.assignedTo ?? null,
      source: "form",
      ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
    })
    .returning();
  return deal;
}

export async function createTestDocument(
  networkId: string,
  dealId: string,
  kind: DocumentKind,
  fileName: string
) {
  const [document] = await db
    .insert(documents)
    .values({
      networkId,
      dealId,
      kind,
      storageKey: `test/${fileName}`,
      fileName,
      mimeType: "application/pdf",
      sizeBytes: 100,
    })
    .returning();
  return document;
}

/** An open vote in which each member has declared that they have no conflict. */
export async function createTestReview(
  deal: { id: string; networkId: string; folderId: string },
  committeeId: string,
  clearedActors: Actor[] = []
) {
  const [review] = await db
    .insert(committeeReviews)
    .values({
      networkId: deal.networkId,
      dealId: deal.id,
      folderId: deal.folderId,
      committeeId,
      scorecardCriteria: [],
    })
    .returning();
  for (const actor of clearedActors) {
    await db.insert(conflictDeclarations).values({
      networkId: deal.networkId,
      reviewId: review.id,
      userId: actor.id,
      hasConflict: false,
    });
  }
  return review;
}
