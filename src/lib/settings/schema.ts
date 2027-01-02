import { z } from "zod";

export const DEFAULT_CURRENCIES = ["USD", "ZMW", "KES"] as const;
export const DEFAULT_INSTRUMENTS = [
  "Equity",
  "SAFE",
  "Convertible Note",
  "Debt",
  "Revenue-Share / Royalty",
] as const;
export const DEFAULT_SECTORS = [
  "Agritech",
  "Fintech",
  "Health",
  "Education",
  "Energy",
  "Logistics",
  "Retail",
  "Manufacturing",
  "Other",
] as const;
export const DEFAULT_STAGES = [
  "Idea",
  "Pre-seed",
  "Seed",
  "Series A",
] as const;
export const DEFAULT_REJECTION_REASONS = [
  "Too early",
  "Valuation",
  "Outside mandate",
  "Incomplete information",
  "Other",
] as const;

export const kpiFieldSchema = z.object({
  key: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  type: z.enum(["number", "currency", "text"]),
});

export const networkSettingsSchema = z.object({
  version: z.literal(1).default(1),
  identity: z
    .object({
      shortName: z.string().max(10).default(""),
      logoStorageKey: z.string().nullable().default(null),
      brandColour: z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/, "Brand colour must be a 6-digit hex code")
        .default("#1E4D3B"),
      publicWebsiteUrl: z.string().url().nullable().default(null),
      defaultLocale: z.string().min(2).max(16).default("en"),
      timeZone: z.string().min(1).max(64).default("Africa/Lusaka"),
    })
    .default({
      shortName: "",
      logoStorageKey: null,
      brandColour: "#1E4D3B",
      publicWebsiteUrl: null,
      defaultLocale: "en",
      timeZone: "Africa/Lusaka",
    }),
  deals: z
    .object({
      currencies: z.array(z.string().length(3)).min(1).default(["USD"]),
      defaultCurrency: z.string().length(3).default("USD"),
      instruments: z.array(z.string().min(1)).min(1).default([...DEFAULT_INSTRUMENTS]),
      sectors: z.array(z.string().min(1)).min(1).default([...DEFAULT_SECTORS]),
      stages: z.array(z.string().min(1)).min(1).default([...DEFAULT_STAGES]),
      countriesAccepted: z.union([z.literal("any"), z.array(z.string().length(2)).min(1)]).default("any"),
      maxDeckSizeMb: z.number().int().positive().max(25).default(25),
      financialStatementsRequired: z.boolean().default(false),
      intakeOpen: z.boolean().default(true),
      intakeClosedMessage: z
        .string()
        .default("Applications are currently closed. Please check back soon."),
      rejectionReasons: z
        .array(z.string().min(1))
        .min(1)
        .default([...DEFAULT_REJECTION_REASONS]),
    })
    .default({
      currencies: ["USD"],
      defaultCurrency: "USD",
      instruments: [...DEFAULT_INSTRUMENTS],
      sectors: [...DEFAULT_SECTORS],
      stages: [...DEFAULT_STAGES],
      countriesAccepted: "any",
      maxDeckSizeMb: 25,
      financialStatementsRequired: false,
      intakeOpen: true,
      intakeClosedMessage: "Applications are currently closed. Please check back soon.",
      rejectionReasons: [...DEFAULT_REJECTION_REASONS],
    }),
  reviews: z
    .object({
      // Committee members see a deal's documents only after they declare no conflict.
      conflictBlocksDocuments: z.boolean().default(true),
    })
    .default({
      conflictBlocksDocuments: true,
    }),
  members: z
    .object({
      softCircleNamesVisibleByDefault: z.boolean().default(false),
    })
    .default({
      softCircleNamesVisibleByDefault: false,
    }),
  portfolio: z
    .object({
      reportingCycle: z.enum(["monthly", "quarterly", "half_yearly"]).default("quarterly"),
      reportDueDays: z.number().int().min(1).max(180).default(30),
      kpiFields: z
        .array(kpiFieldSchema)
        .min(1)
        .default([
          { key: "revenue", label: "Revenue", type: "currency" },
          { key: "customers", label: "Customers", type: "number" },
          { key: "headcount", label: "Headcount", type: "number" },
          { key: "cash_runway_months", label: "Cash runway (months)", type: "number" },
          { key: "key_updates", label: "Key updates", type: "text" },
        ]),
    })
    .default({
      reportingCycle: "quarterly",
      reportDueDays: 30,
      kpiFields: [
        { key: "revenue", label: "Revenue", type: "currency" },
        { key: "customers", label: "Customers", type: "number" },
        { key: "headcount", label: "Headcount", type: "number" },
        { key: "cash_runway_months", label: "Cash runway (months)", type: "number" },
        { key: "key_updates", label: "Key updates", type: "text" },
      ],
    }),
  consent: z
    .object({
      retentionMonths: z.number().int().min(1).max(120).default(24),
    })
    .default({
      retentionMonths: 24,
    }),
});

export type NetworkSettings = z.infer<typeof networkSettingsSchema>;
export type KpiField = z.infer<typeof kpiFieldSchema>;

export function parseNetworkSettings(input: unknown): NetworkSettings {
  return networkSettingsSchema.parse(input ?? {});
}
