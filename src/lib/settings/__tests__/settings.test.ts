import { describe, expect, it } from "vitest";
import { parseNetworkSettings } from "@/lib/settings/schema";

describe("networkSettingsSchema", () => {
  it("applies default MVP settings for an empty object", () => {
    const parsed = parseNetworkSettings({});
    expect(parsed.version).toBe(1);
    expect(parsed.identity.brandColour).toBe("#1E4D3B");
    expect(parsed.identity.timeZone).toBe("Africa/Lusaka");
    expect(parsed.deals.maxDeckSizeMb).toBe(25);
    expect(parsed.deals.intakeOpen).toBe(true);
    expect(parsed.portfolio.reportingCycle).toBe("quarterly");
    expect(parsed.portfolio.reportDueDays).toBe(30);
    expect(parsed.consent.retentionMonths).toBe(24);
  });

  it("rejects invalid hex brand colours", () => {
    expect(() =>
      parseNetworkSettings({
        identity: { brandColour: "green" },
      })
    ).toThrow();
  });

  it("accepts custom currencies and KPI fields", () => {
    const parsed = parseNetworkSettings({
      deals: {
        currencies: ["ZMW", "USD", "KES"],
        defaultCurrency: "ZMW",
      },
      portfolio: {
        kpiFields: [{ key: "mrr", label: "MRR", type: "currency" }],
      },
    });
    expect(parsed.deals.currencies).toEqual(["ZMW", "USD", "KES"]);
    expect(parsed.deals.defaultCurrency).toBe("ZMW");
    expect(parsed.portfolio.kpiFields).toHaveLength(1);
  });
});
