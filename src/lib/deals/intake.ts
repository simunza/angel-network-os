import { z } from "zod";
import type { NetworkSettings } from "@/lib/settings/schema";

export function buildIntakeSchema(settings: NetworkSettings) {
  const allowedCurrencies = new Set(
    settings.deals.currencies.map((c) => c.toUpperCase())
  );
  const allowedSectors = new Set(settings.deals.sectors);
  const allowedStages = new Set(settings.deals.stages);
  const allowedInstruments = new Set(settings.deals.instruments);
  const allowedCountries =
    settings.deals.countriesAccepted === "any"
      ? null
      : new Set(settings.deals.countriesAccepted.map((c) => c.toUpperCase()));

  return z.object({
    companyName: z
      .string()
      .trim()
      .min(1, "Company name is required")
      .max(120, "Company name is too long"),
    founderName: z
      .string()
      .trim()
      .min(1, "Founder name is required")
      .max(120, "Founder name is too long"),
    founderEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid founder email address"),
    founderPhone: z
      .string()
      .trim()
      .max(40, "Phone number is too long")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    country: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Use a 2-letter ISO country code (e.g. ZM)")
      .refine(
        (code) => !allowedCountries || allowedCountries.has(code),
        "Country is outside the accepted countries for this network"
      ),
    city: z
      .string()
      .trim()
      .max(80, "City is too long")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    sector: z
      .string()
      .trim()
      .refine((v) => allowedSectors.has(v), "Select a valid sector"),
    stage: z
      .string()
      .trim()
      .refine((v) => allowedStages.has(v), "Select a valid stage"),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => allowedCurrencies.has(v), "Select a valid currency"),
    askAmount: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid positive funding ask")
      .refine((v) => Number(v) > 0, "Funding ask must be greater than zero")
      .transform((v) => Number(v).toFixed(2)),
    instrument: z
      .string()
      .trim()
      .refine((v) => allowedInstruments.has(v), "Select a valid instrument"),
    summary: z
      .string()
      .trim()
      .min(10, "Summary must be at least 10 characters")
      .max(2000, "Summary must be 2000 characters or fewer"),
    consentAccepted: z
      .union([z.literal("on"), z.literal("true"), z.literal(true)])
      .transform(() => true),
  });
}

export type ParsedIntakeInput = z.infer<ReturnType<typeof buildIntakeSchema>>;
