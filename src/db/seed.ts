import { and, eq, like } from "drizzle-orm";
import { db, getSql } from "./index";
import { putPrivateObject } from "../lib/storage/s3";
import { ensureAuthUser } from "../lib/auth/people";
import { buildDemoPdf } from "./demo-pdf";
import {
  auditLogs,
  commitments,
  committeeMembers,
  committeeReviews,
  committees,
  conflictDeclarations,
  deals,
  documents,
  emailTemplates,
  folders,
  memberTheses,
  messages,
  networkSettings,
  networks,
  notes,
  portfolioCompanies,
  portfolioCompanyUsers,
  portfolioInvestors,
  reports,
  users,
  votes,
  type ScorecardCriterion,
} from "./schema";
import { parseNetworkSettings } from "../lib/settings/schema";
import { DEMO_CONSENT_TEXT } from "./demo-consent";

const DEFAULT_SCORECARD: ScorecardCriterion[] = [
  { key: "team", label: "Team", description: "Founder experience and execution fit" },
  { key: "market", label: "Market", description: "Market size, urgency, and dynamics" },
  { key: "product", label: "Product", description: "Differentiation and defensibility" },
  { key: "traction", label: "Traction", description: "Early revenue, users, or pilots" },
  { key: "fit", label: "Fit with the network", description: "Alignment with angel expertise" },
];

const SCREENING_SCORECARD: ScorecardCriterion[] = [
  { key: "mandate", label: "Mandate", description: "Sector, stage and country that we invest in" },
  { key: "team", label: "Team", description: "Founder experience and execution fit" },
  { key: "readiness", label: "Readiness", description: "Complete application, ready for questions" },
];

async function main(): Promise<void> {
  console.info("Seeding Lakeside Angel Network (demo)...");

  await db.transaction(async (tx) => {
    const [existingNetwork] = await tx
      .select()
      .from(networks)
      .where(eq(networks.slug, "demo"))
      .limit(1);

    const network =
      existingNetwork ??
      (
        await tx
          .insert(networks)
          .values({
            name: "Lakeside Angel Network",
            slug: "demo",
          })
          .returning()
      )[0];

    const settingsPayload = parseNetworkSettings({
      identity: {
        shortName: "LAN",
        brandColour: "#1E4D3B",
        timeZone: "Africa/Lusaka",
      },
      deals: {
        currencies: ["ZMW", "USD", "KES"],
        defaultCurrency: "ZMW",
        intakeOpen: true,
      },
    });

    const [existingSettings] = await tx
      .select()
      .from(networkSettings)
      .where(eq(networkSettings.networkId, network.id))
      .limit(1);

    // The seed may ship new consent wording. Bump the version only when the
    // text actually changes, so a second run doesn't invalidate what the
    // seeded deals agreed to.
    const consentChanged = existingSettings?.consentText !== DEMO_CONSENT_TEXT;
    const consentVersion = consentChanged
      ? (existingSettings?.consentVersion ?? 0) + 1
      : (existingSettings?.consentVersion ?? 1);

    await tx
      .insert(networkSettings)
      .values({
        networkId: network.id,
        settings: settingsPayload,
        consentText: DEMO_CONSENT_TEXT,
        consentVersion,
      })
      .onConflictDoUpdate({
        target: networkSettings.networkId,
        set: {
          settings: settingsPayload,
          consentText: DEMO_CONSENT_TEXT,
          consentVersion,
          updatedAt: new Date(),
        },
      });

    const userSpecs = [
      { name: "Chipo Mwale", email: "admin@example.org", role: "admin" as const },
      { name: "Daniel Phiri", email: "analyst@example.org", role: "analyst" as const },
      { name: "Ruth Tembo", email: "ruth@example.org", role: "member" as const },
      { name: "Joseph Lungu", email: "joseph@example.org", role: "member" as const },
      { name: "Ama Mensah", email: "ama@example.org", role: "member" as const },
      { name: "Peter Zulu", email: "peter@example.org", role: "member" as const },
      { name: "Naledi Dube", email: "naledi@example.org", role: "member" as const },
      { name: "Samuel Kariuki", email: "samuel@example.org", role: "member" as const },
      { name: "Faith Mulenga", email: "faith@example.org", role: "member" as const },
      { name: "Brian Sakala", email: "brian@example.org", role: "member" as const },
      { name: "Esther Banda", email: "esther@example.org", role: "member" as const },
      { name: "Grace Njobvu", email: "grace@example.org", role: "member" as const },
      { name: "AquaFresh Fisheries", email: "aquafresh@example.org", role: "portfolio_company" as const },
      { name: "KopaRide", email: "koparide@example.org", role: "portfolio_company" as const },
      { name: "TutorBox", email: "tutorbox@example.org", role: "portfolio_company" as const },
    ];

    const userByEmail = new Map<string, string>();
    for (const u of userSpecs) {
      const authUserId = await ensureAuthUser(tx, u.email);
      const [row] = await tx
        .insert(users)
        .values({
          networkId: network.id,
          authUserId,
          email: u.email,
          name: u.name,
          role: u.role,
          status: "active",
        })
        .onConflictDoUpdate({
          target: [users.networkId, users.email],
          set: { name: u.name, role: u.role, status: "active", updatedAt: new Date() },
        })
        .returning({ id: users.id, email: users.email });
      userByEmail.set(row.email, row.id);
    }

    const uid = (email: string) => {
      const id = userByEmail.get(email);
      if (!id) throw new Error(`Missing seeded user: ${email}`);
      return id;
    };

    const [pipelineCommittee] = await tx
      .insert(committees)
      .values({
        networkId: network.id,
        name: "Pipeline Committee",
        position: 0,
      })
      .onConflictDoUpdate({
        target: [committees.networkId, committees.name],
        set: { position: 0, updatedAt: new Date() },
      })
      .returning();

    const [investmentCommittee] = await tx
      .insert(committees)
      .values({
        networkId: network.id,
        name: "Investment Committee",
        position: 1,
      })
      .onConflictDoUpdate({
        target: [committees.networkId, committees.name],
        set: { position: 1, updatedAt: new Date() },
      })
      .returning();

    const seatSpecs = [
      { committeeId: pipelineCommittee.id, email: "ruth@example.org", isChair: true },
      { committeeId: pipelineCommittee.id, email: "joseph@example.org", isChair: false },
      { committeeId: pipelineCommittee.id, email: "ama@example.org", isChair: false },
      { committeeId: investmentCommittee.id, email: "peter@example.org", isChair: true },
      { committeeId: investmentCommittee.id, email: "ruth@example.org", isChair: false },
      { committeeId: investmentCommittee.id, email: "naledi@example.org", isChair: false },
      { committeeId: investmentCommittee.id, email: "samuel@example.org", isChair: false },
    ];
    for (const seat of seatSpecs) {
      await tx
        .insert(committeeMembers)
        .values({
          committeeId: seat.committeeId,
          userId: uid(seat.email),
          networkId: network.id,
          isChair: seat.isChair,
        })
        .onConflictDoUpdate({
          target: [committeeMembers.committeeId, committeeMembers.userId],
          set: { isChair: seat.isChair },
        });
    }

    // committeeId says who decides the stage. Without one, staff decide.
    const folderSpecs = [
      { name: "Inbox", type: "inbox" as const, committeeId: null, criteria: [], visibleToMembers: false, stageEmailTemplate: null },
      { name: "Screening", type: "working" as const, committeeId: null, criteria: SCREENING_SCORECARD, visibleToMembers: false, stageEmailTemplate: null },
      { name: "Pipeline Committee Vote", type: "working" as const, committeeId: pipelineCommittee.id, criteria: DEFAULT_SCORECARD, visibleToMembers: false, stageEmailTemplate: "shortlisted" },
      { name: "Pitch Day", type: "working" as const, committeeId: null, criteria: [], visibleToMembers: true, stageEmailTemplate: "invited_to_pitch" },
      { name: "Due Diligence", type: "working" as const, committeeId: null, criteria: [], visibleToMembers: false, stageEmailTemplate: null },
      { name: "Investment Committee", type: "working" as const, committeeId: investmentCommittee.id, criteria: DEFAULT_SCORECARD, visibleToMembers: true, stageEmailTemplate: null },
      { name: "Invested", type: "invested" as const, committeeId: null, criteria: [], visibleToMembers: false, stageEmailTemplate: "invested" },
      { name: "Rejected", type: "rejected" as const, committeeId: null, criteria: [], visibleToMembers: false, stageEmailTemplate: "rejected" },
      { name: "On Hold", type: "on_hold" as const, committeeId: null, criteria: [], visibleToMembers: false, stageEmailTemplate: null },
    ];

    const folderByName = new Map<string, string>();
    for (const [position, { criteria, ...f }] of folderSpecs.entries()) {
      const values = { ...f, position, scorecardCriteria: criteria };
      const [row] = await tx
        .insert(folders)
        .values({ networkId: network.id, ...values })
        .onConflictDoUpdate({
          target: [folders.networkId, folders.name],
          set: { ...values, updatedAt: new Date() },
        })
        .returning({ id: folders.id, name: folders.name });
      folderByName.set(row.name, row.id);
    }

    const theses = [
      { email: "ruth@example.org", sectors: ["Agritech", "Fintech"], stages: ["Seed"], currencies: ["ZMW", "USD"], ticketMin: "5000.00", ticketMax: "25000.00" },
      { email: "joseph@example.org", sectors: ["Logistics", "Retail"], stages: ["Pre-seed", "Seed"], currencies: ["ZMW"], ticketMin: "2000.00", ticketMax: "10000.00" },
      { email: "ama@example.org", sectors: ["Health", "Education"], stages: ["Seed", "Series A"], currencies: ["USD"], ticketMin: "10000.00", ticketMax: "50000.00" },
      { email: "peter@example.org", sectors: ["Energy", "Manufacturing"], stages: ["Seed", "Series A"], currencies: ["USD"], ticketMin: "20000.00", ticketMax: "100000.00" },
      { email: "naledi@example.org", sectors: ["Fintech"], stages: ["Pre-seed", "Seed"], currencies: ["USD", "KES"], ticketMin: "5000.00", ticketMax: "20000.00" },
      { email: "samuel@example.org", sectors: ["Agritech", "Logistics"], stages: ["Seed"], currencies: ["KES", "USD"], ticketMin: "10000.00", ticketMax: "30000.00" },
      { email: "faith@example.org", sectors: ["Health"], stages: ["Pre-seed"], currencies: ["ZMW"], ticketMin: "1000.00", ticketMax: "5000.00" },
      { email: "brian@example.org", sectors: ["Energy"], stages: ["Seed"], currencies: ["ZMW", "USD"], ticketMin: "5000.00", ticketMax: "15000.00" },
      { email: "esther@example.org", sectors: ["Education", "Retail"], stages: ["Pre-seed", "Seed"], currencies: ["ZMW"], ticketMin: "2000.00", ticketMax: "8000.00" },
      { email: "grace@example.org", sectors: [], stages: [], currencies: ["ZMW"], ticketMin: "1000.00", ticketMax: "5000.00" },
    ];

    for (const tSpec of theses) {
      await tx
        .insert(memberTheses)
        .values({
          userId: uid(tSpec.email),
          networkId: network.id,
          sectors: tSpec.sectors,
          stages: tSpec.stages,
          currencies: tSpec.currencies,
          ticketMin: tSpec.ticketMin,
          ticketMax: tSpec.ticketMax,
          ticketCurrency: "USD",
          countries: [],
        })
        .onConflictDoUpdate({
          target: memberTheses.userId,
          set: {
            sectors: tSpec.sectors,
            stages: tSpec.stages,
            currencies: tSpec.currencies,
            ticketMin: tSpec.ticketMin,
            ticketMax: tSpec.ticketMax,
            updatedAt: new Date(),
          },
        });
    }

    const templateSpecs = [
      { key: "application_received", subject: "Application received — {{company_name}}", body: "Hi {{founder_name}},\n\nThank you for applying to {{network_name}} with {{company_name}}." },
      { key: "shortlisted", subject: "{{company_name}} shortlisted for committee review", body: "Hi {{founder_name}},\n\nGood news — {{company_name}} has moved to our Pipeline Committee." },
      { key: "invited_to_pitch", subject: "Invitation to pitch — {{company_name}}", body: "Hi {{founder_name}},\n\nWe would like to invite {{company_name}} to pitch to our members." },
      { key: "more_information", subject: "Follow-up questions for {{company_name}}", body: "Hi {{founder_name}},\n\nOur screening team has a few follow-up questions regarding {{company_name}}." },
      { key: "rejected", subject: "Update on your {{network_name}} application", body: "Hi {{founder_name}},\n\nThank you for sharing {{company_name}} with us. We are unable to move forward at this time ({{reason}})." },
      { key: "invested", subject: "Welcome to the {{network_name}} portfolio", body: "Hi {{founder_name}},\n\nCongratulations — {{company_name}} is now part of our portfolio." },
      { key: "deal_match_alert", subject: "Deal matching your thesis: {{company_name}}", body: "A new deal ({{company_name}}) matches your investment thesis on {{network_name}}: {{deal_link}}" },
      { key: "report_received", subject: "Quarterly report received — {{company_name}}", body: "Thank you for submitting the latest update for {{company_name}}." },
      { key: "sign_in_link", subject: "Sign in to {{network_name}}", body: "Use your single-use sign-in link (valid for 15 minutes): {{deal_link}}" },
    ];

    for (const tpl of templateSpecs) {
      await tx
        .insert(emailTemplates)
        .values({ networkId: network.id, locale: "en", ...tpl })
        .onConflictDoUpdate({
          target: [emailTemplates.networkId, emailTemplates.key, emailTemplates.locale],
          set: { subject: tpl.subject, body: tpl.body, updatedAt: new Date() },
        });
    }

    const existingDeals = await tx
      .select({ id: deals.id, companyName: deals.companyName })
      .from(deals)
      .where(eq(deals.networkId, network.id));

    if (existingDeals.length === 0) {
      const now = new Date();
      const dealSpecs = [
        { companyName: "PayKwacha", founderName: "Tawanda Moyo", founderEmail: "paykwacha@example.org", country: "ZM", city: "Lusaka", sector: "Fintech", stage: "Pre-seed", askAmount: "40000.00", currency: "USD", instrument: "SAFE", folder: "Inbox", summary: "Mobile merchant settlement and cross-border collections for SMEs.", assignedTo: null, rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "SolarHub Kits", founderName: "Chileshe Mumba", founderEmail: "solarhub@example.org", country: "ZM", city: "Ndola", sector: "Energy", stage: "Seed", askAmount: "150000.00", currency: "USD", instrument: "Convertible Note", folder: "Screening", summary: "Pay-as-you-go solar micro-grids for peri-urban agro-processors.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "ClinicQ", founderName: "Mutale Mwamba", founderEmail: "clinicq@example.org", country: "ZM", city: "Lusaka", sector: "Health", stage: "Seed", askAmount: "80000.00", currency: "USD", instrument: "Equity", folder: "Screening", summary: "Outpatient queue management and electronic triage for private clinics.", assignedTo: null, rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "CargoConnect", founderName: "Wanjiku Njoroge", founderEmail: "cargoconnect@example.org", country: "KE", city: "Nairobi", sector: "Logistics", stage: "Seed", askAmount: "6000000.00", currency: "KES", instrument: "Revenue-Share / Royalty", folder: "Pipeline Committee Vote", summary: "Backhaul freight matching across East and Southern African corridors.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "LearnLite", founderName: "Bwalya Kaunda", founderEmail: "learnlite@example.org", country: "ZM", city: "Kitwe", sector: "Education", stage: "Pre-seed", askAmount: "300000.00", currency: "ZMW", instrument: "Debt", folder: "Pipeline Committee Vote", summary: "Offline-first curriculum tablets for community secondary schools.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "HarvestBox", founderName: "Nchimunya Daka", founderEmail: "harvestbox@example.org", country: "ZM", city: "Choma", sector: "Agritech", stage: "Seed", askAmount: "90000.00", currency: "USD", instrument: "Equity", folder: "Pitch Day", summary: "Solar cold rooms that small-scale vegetable growers rent by the crate.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "GreenBrick", founderName: "Tendai Ncube", founderEmail: "greenbrick@example.org", country: "ZM", city: "Lusaka", sector: "Manufacturing", stage: "Series A", askAmount: "500000.00", currency: "USD", instrument: "Equity", folder: "Due Diligence", summary: "Low-carbon compressed earth building blocks using quarry tailings.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "FarmLedger", founderName: "Kofi Boateng", founderEmail: "farmledger@example.org", country: "ZM", city: "Lusaka", sector: "Agritech", stage: "Seed", askAmount: "120000.00", currency: "USD", instrument: "SAFE", folder: "Investment Committee", summary: "Input credit scoring and off-take bookkeeping for smallholder cooperatives.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: uid("ruth@example.org"), rejectedAt: null },
        { companyName: "ShopMtaa", founderName: "Amina Hassan", founderEmail: "shopmtaa@example.org", country: "KE", city: "Mombasa", sector: "Retail", stage: "Pre-seed", askAmount: "2500000.00", currency: "KES", instrument: "Equity", folder: "On Hold", summary: "Neighborhood kiosk inventory restocking with 24-hour delivery.", assignedTo: uid("analyst@example.org"), rejectionReason: null, syndicateLeadId: null, rejectedAt: null },
        { companyName: "QuickFuel", founderName: "Lombe Chanda", founderEmail: "quickfuel@example.org", country: "ZM", city: "Lusaka", sector: "Energy", stage: "Idea", askAmount: "50000.00", currency: "ZMW", instrument: "Equity", folder: "Rejected", summary: "Early concept for mobile LPG cylinder swapping.", assignedTo: null, rejectionReason: "Too early", syndicateLeadId: null, rejectedAt: now },
        { companyName: "MediTrack", founderName: "Zanele Khumalo", founderEmail: "meditrack@example.org", country: "ZM", city: "Lusaka", sector: "Health", stage: "Seed", askAmount: "200000.00", currency: "USD", instrument: "Equity", folder: "Rejected", summary: "Cold-chain vaccine logistics outside network mandate.", assignedTo: null, rejectionReason: "Outside mandate", syndicateLeadId: null, rejectedAt: now },
      ];

      const insertedDeals = new Map<string, string>();
      for (const d of dealSpecs) {
        const folderId = folderByName.get(d.folder)!;
        const [created] = await tx
          .insert(deals)
          .values({
            networkId: network.id,
            folderId,
            companyName: d.companyName,
            founderName: d.founderName,
            founderEmail: d.founderEmail,
            country: d.country,
            city: d.city,
            sector: d.sector,
            stage: d.stage,
            askAmount: d.askAmount,
            currency: d.currency,
            instrument: d.instrument,
            summary: d.summary,
            assignedTo: d.assignedTo,
            rejectionReason: d.rejectionReason,
            syndicateLeadId: d.syndicateLeadId,
            consentVersion: 1,
            consentedAt: now,
            source: "import",
            folderChangedAt: now,
            rejectedAt: d.rejectedAt,
          })
          .returning({ id: deals.id, companyName: deals.companyName });
        insertedDeals.set(created.companyName, created.id);

        await tx.insert(documents).values({
          networkId: network.id,
          dealId: created.id,
          kind: "deck",
          storageKey: `${network.slug}/demo-${created.id}-deck.pdf`,
          fileName: `${created.companyName} Pitch Deck (Fictional demo company).pdf`,
          mimeType: "application/pdf",
          sizeBytes: 124_000,
        });
      }

      const greenBrickId = insertedDeals.get("GreenBrick")!;
      await tx.insert(documents).values({
        networkId: network.id,
        dealId: greenBrickId,
        kind: "financials",
        storageKey: `${network.slug}/demo-${greenBrickId}-financials.pdf`,
        fileName: "GreenBrick Financial Summary (Fictional demo company).pdf",
        mimeType: "application/pdf",
        sizeBytes: 84_000,
      });

      const cargoId = insertedDeals.get("CargoConnect")!;
      const [cargoReview] = await tx
        .insert(committeeReviews)
        .values({
          networkId: network.id,
          dealId: cargoId,
          committeeId: pipelineCommittee.id,
          folderId: folderByName.get("Pipeline Committee Vote")!,
          scorecardCriteria: DEFAULT_SCORECARD,
          status: "open",
        })
        .returning();
      await tx.insert(conflictDeclarations).values({
        networkId: network.id,
        reviewId: cargoReview.id,
        userId: uid("joseph@example.org"),
        hasConflict: true,
        details: "Advisor to founder's previous logistics venture.",
      });

      const learnLiteId = insertedDeals.get("LearnLite")!;
      const [learnReview] = await tx
        .insert(committeeReviews)
        .values({
          networkId: network.id,
          dealId: learnLiteId,
          committeeId: pipelineCommittee.id,
          folderId: folderByName.get("Pipeline Committee Vote")!,
          scorecardCriteria: DEFAULT_SCORECARD,
          status: "open",
        })
        .returning();

      for (const voterEmail of ["joseph@example.org", "ama@example.org"]) {
        const voterId = uid(voterEmail);
        await tx.insert(conflictDeclarations).values({
          networkId: network.id,
          reviewId: learnReview.id,
          userId: voterId,
          hasConflict: false,
        });
        await tx.insert(votes).values({
          networkId: network.id,
          reviewId: learnReview.id,
          userId: voterId,
          scores: { team: 4, market: 4, product: 4, traction: 3, fit: 5 },
          decision: "proceed",
          comment: "Strong community school distribution.",
        });
      }

      const farmLedgerId = insertedDeals.get("FarmLedger")!;
      await tx.insert(commitments).values([
        {
          networkId: network.id,
          dealId: farmLedgerId,
          userId: uid("peter@example.org"),
          amount: "50000.00",
          currency: "USD",
          showName: true,
        },
        {
          networkId: network.id,
          dealId: farmLedgerId,
          userId: uid("ruth@example.org"),
          amount: "35000.00",
          currency: "USD",
          showName: true,
        },
      ]);

      await tx.insert(notes).values({
        networkId: network.id,
        dealId: insertedDeals.get("SolarHub Kits")!,
        authorId: uid("analyst@example.org"),
        folderId: folderByName.get("Screening")!,
        body: "Unit economics look solid; verifying distributor margins.",
      });

      await tx.insert(messages).values({
        networkId: network.id,
        dealId: insertedDeals.get("QuickFuel")!,
        templateKey: "rejected",
        toEmail: "quickfuel@example.org",
        subject: "Update on your Lakeside Angel Network application",
        body: "Thank you for sharing QuickFuel with us. Too early for our current cohort.",
        sentBy: uid("admin@example.org"),
        status: "sent",
        sentAt: now,
      });

      await tx.insert(auditLogs).values({
        networkId: network.id,
        actorId: uid("admin@example.org"),
        action: "network.seeded",
        entityType: "network",
        entityId: network.id,
        metadata: { networkSlug: network.slug, dealsCount: dealSpecs.length },
      });
    }

    const portfolioSpecs = [
      {
        name: "AquaFresh Fisheries",
        sector: "Agritech",
        instrument: "Equity",
        amount: "60000.00",
        currency: "USD",
        investedOn: "2025-03-15",
        companyEmail: "aquafresh@example.org",
        investors: ["ruth@example.org", "peter@example.org", "samuel@example.org"],
        overdue: false,
      },
      {
        name: "KopaRide",
        sector: "Logistics",
        instrument: "Convertible Note",
        amount: "900000.00",
        currency: "ZMW",
        investedOn: "2025-09-10",
        companyEmail: "koparide@example.org",
        investors: ["joseph@example.org", "brian@example.org", "esther@example.org"],
        overdue: true,
      },
      {
        name: "TutorBox",
        sector: "Education",
        instrument: "SAFE",
        amount: "25000.00",
        currency: "USD",
        investedOn: "2026-01-20",
        companyEmail: "tutorbox@example.org",
        investors: ["ama@example.org", "faith@example.org"],
        overdue: false,
      },
    ];

    for (const pc of portfolioSpecs) {
      const [company] = await tx
        .insert(portfolioCompanies)
        .values({
          networkId: network.id,
          name: pc.name,
          sector: pc.sector,
          instrument: pc.instrument,
          amount: pc.amount,
          currency: pc.currency,
          investedOn: pc.investedOn,
          status: "active",
        })
        .onConflictDoUpdate({
          target: [portfolioCompanies.networkId, portfolioCompanies.name],
          set: { sector: pc.sector, amount: pc.amount, updatedAt: new Date() },
        })
        .returning();

      await tx
        .insert(portfolioCompanyUsers)
        .values({
          portfolioCompanyId: company.id,
          userId: uid(pc.companyEmail),
          networkId: network.id,
        })
        .onConflictDoNothing();

      for (const invEmail of pc.investors) {
        await tx
          .insert(portfolioInvestors)
          .values({
            portfolioCompanyId: company.id,
            userId: uid(invEmail),
            networkId: network.id,
          })
          .onConflictDoNothing();
      }

      const [existingReport] = await tx
        .select({ id: reports.id })
        .from(reports)
        .where(
          and(
            eq(reports.portfolioCompanyId, company.id),
            eq(reports.periodLabel, "2026-Q3")
          )
        )
        .limit(1);

      if (!existingReport) {
        await tx.insert(reports).values({
          networkId: network.id,
          portfolioCompanyId: company.id,
          periodLabel: "2026-Q3",
          periodEnd: "2026-09-30",
          dueOn: "2026-10-30",
          submittedAt: pc.overdue ? null : new Date("2026-10-20T10:00:00Z"),
          submittedBy: pc.overdue ? null : uid(pc.companyEmail),
          kpis: pc.overdue
            ? {}
            : { revenue: 18500, customers: 140, headcount: 14, cash_runway_months: 11, key_updates: "Quarterly metrics on track." },
        });
      }
    }
  });

  await uploadDemoDocuments();

  console.info("Lakeside Angel Network seed complete.");
}

function formatMoney(amount: string, currency: string): string {
  const value = Number(amount);
  return `${currency} ${value.toLocaleString("en-US")}`;
}

/**
 * Uploads a generated PDF for every seeded document, and repairs existing
 * demo databases too. Decks get two pages (company and summary, then ask,
 * stage and sector); financial summaries get one page of invented figures.
 */
async function uploadDemoDocuments(): Promise<void> {
  const [network] = await db
    .select({ id: networks.id })
    .from(networks)
    .where(eq(networks.slug, "demo"))
    .limit(1);
  if (!network) return;

  const rows = await db
    .select({
      documentId: documents.id,
      kind: documents.kind,
      storageKey: documents.storageKey,
      companyName: deals.companyName,
      summary: deals.summary,
      askAmount: deals.askAmount,
      currency: deals.currency,
      stage: deals.stage,
      sector: deals.sector,
    })
    .from(documents)
    .innerJoin(deals, eq(documents.dealId, deals.id))
    .where(
      and(
        eq(documents.networkId, network.id),
        like(documents.storageKey, "demo/demo-%")
      )
    );

  try {
    for (const row of rows) {
      const pages =
        row.kind === "financials"
          ? [
              [
                "Financial summary",
                `Revenue (last 12 months): ${formatMoney(row.askAmount, row.currency)}`,
                "Gross margin: 38%",
                "Monthly operating costs: 45% of revenue",
                "Cash on hand: about 6 months of runway",
              ],
            ]
          : [
              [row.companyName, row.summary],
              [
                `Ask: ${formatMoney(row.askAmount, row.currency)}`,
                `Stage: ${row.stage}`,
                `Sector: ${row.sector}`,
              ],
            ];
      const pdf = buildDemoPdf(pages);
      await putPrivateObject({
        key: row.storageKey,
        body: pdf,
        contentType: "application/pdf",
      });
      await db
        .update(documents)
        .set({ sizeBytes: pdf.byteLength })
        .where(
          and(
            eq(documents.id, row.documentId),
            eq(documents.networkId, network.id)
          )
        );
    }
  } catch (err) {
    throw new Error(
      "Demo document upload failed. Is the storage service running? Start it with: docker compose up -d",
      { cause: err }
    );
  }
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getSql().end();
  });
