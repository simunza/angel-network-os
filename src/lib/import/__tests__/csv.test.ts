import { describe, expect, it } from "vitest";
import {
  parseCsvText,
  parseMembersCsv,
  parsePortfolioCsv,
} from "@/lib/import/csv";

describe("parseCsvText", () => {
  it("handles quoted commas, escaped quotes, and CRLF line endings", () => {
    const rows = parseCsvText(
      'name,email,notes\r\n"Mwale, Chipo",CHIPO@example.org,"Said ""hello"""\r\n'
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(["name", "email", "notes"]);
    expect(rows[1]).toEqual(["Mwale, Chipo", "CHIPO@example.org", 'Said "hello"']);
  });
});

describe("parseMembersCsv", () => {
  it("parses valid member rows with normalized lowercase emails and committees", () => {
    const csv = [
      "name,email,role,phone,committees",
      "Ruth Tembo,RUTH@example.org,member,+260971000001,Pipeline Committee;Investment Committee",
      "Chipo Mwale,admin@example.org,admin,,",
    ].join("\n");

    const result = parseMembersCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({
      name: "Ruth Tembo",
      email: "ruth@example.org",
      role: "member",
      phone: "+260971000001",
      committees: ["Pipeline Committee", "Investment Committee"],
    });
  });

  it("reports row-level validation errors for bad role or email", () => {
    const csv = [
      "name,email,role",
      "Bad User,not-an-email,superuser",
    ].join("\n");

    const result = parseMembersCsv(csv);
    expect(result.rows).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].rowNumber).toBe(2);
  });
});

describe("parsePortfolioCsv", () => {
  it("parses portfolio rows with default sector and status", () => {
    const csv = [
      "name,sector,instrument,amount,currency,invested_on,status,investors,company_email",
      "AquaFresh Fisheries,Agritech,Equity,60000,usd,2025-03-01,active,ruth@example.org;peter@example.org,aquafresh@example.org",
      "KopaRide,,Convertible Note,900000.00,ZMW,2025-09-15,,,,",
    ].join("\n");

    const result = parsePortfolioCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].currency).toBe("USD");
    expect(result.rows[0].investors).toEqual(["ruth@example.org", "peter@example.org"]);
    expect(result.rows[1].sector).toBe("Other");
    expect(result.rows[1].status).toBe("active");
  });
});
