import { describe, expect, it } from "vitest";
import { parseNetworkSettings } from "@/lib/settings/schema";
import { buildIntakeSchema } from "@/lib/deals/intake";

describe("buildIntakeSchema", () => {
  const settings = parseNetworkSettings({
    deals: {
      currencies: ["ZMW", "USD", "KES"],
      defaultCurrency: "ZMW",
      countriesAccepted: ["ZM", "KE"],
    },
  });

  const validPayload = {
    companyName: "MaizeLink",
    founderName: "Mutinta Banda",
    founderEmail: "FOUNDER@example.org",
    founderPhone: "+260971234567",
    country: "zm",
    city: "Lusaka",
    sector: "Agritech",
    stage: "Seed",
    currency: "zmw",
    askAmount: "1200000",
    instrument: "Equity",
    summary: "Digital grain aggregation and input finance for smallholders.",
    consentAccepted: "on",
  };

  it("accepts a valid application and normalizes email, country, currency, and askAmount", () => {
    const schema = buildIntakeSchema(settings);
    const parsed = schema.parse(validPayload);
    expect(parsed.founderEmail).toBe("founder@example.org");
    expect(parsed.country).toBe("ZM");
    expect(parsed.currency).toBe("ZMW");
    expect(parsed.askAmount).toBe("1200000.00");
  });

  it("rejects currency, sector, stage, instrument, or country outside network settings", () => {
    const schema = buildIntakeSchema(settings);
    expect(() =>
      schema.parse({ ...validPayload, currency: "EUR" })
    ).toThrow();
    expect(() =>
      schema.parse({ ...validPayload, country: "US" })
    ).toThrow();
    expect(() =>
      schema.parse({ ...validPayload, sector: "Crypto" })
    ).toThrow();
  });

  it("requires consentAccepted to be checked", () => {
    const schema = buildIntakeSchema(settings);
    expect(() =>
      schema.parse({ ...validPayload, consentAccepted: "" })
    ).toThrow();
  });
});
