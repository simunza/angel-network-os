import { describe, expect, it } from "vitest";
import { renderTemplate } from "@/lib/email/templates";

describe("renderTemplate", () => {
  it("replaces known placeholders and leaves unknown placeholders safely untouched or empty", () => {
    const rendered = renderTemplate(
      "Hi {{founder_name}}, {{company_name}} was received by {{network_name}}.",
      {
        founder_name: "Chanda",
        company_name: "MaizeLink",
        network_name: "Lakeside Angel Network",
      }
    );
    expect(rendered).toBe(
      "Hi Chanda, MaizeLink was received by Lakeside Angel Network."
    );
  });

  it("handles missing values cleanly without throwing", () => {
    const rendered = renderTemplate("Contact {{privacy_contact_email}} ({{missing}})", {
      privacy_contact_email: "privacy@example.org",
    });
    expect(rendered).toBe("Contact privacy@example.org ()");
  });
});
