import { describe, expect, it } from "vitest";
import { DEMO_CONSENT_TEXT } from "@/db/demo-consent";
import { renderTemplate } from "@/lib/email/templates";

describe("DEMO_CONSENT_TEXT", () => {
  it("renders fully with the variables the apply page provides", () => {
    const rendered = renderTemplate(DEMO_CONSENT_TEXT, {
      network_name: "Lakeside Angel Network",
      committee_names: "Pipeline Committee, Investment Committee",
      storage_provider: "Local RustFS (S3-compatible)",
      storage_region: "this computer (local development)",
      retention_months: 24,
      privacy_contact_email: "coordinator@example.org",
    });

    expect(rendered).not.toMatch(/\{\{/);
    expect(rendered).not.toContain("in auto");
  });
});
