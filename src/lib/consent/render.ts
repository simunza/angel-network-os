import { renderTemplate } from "@/lib/email/templates";

export const CONSENT_FALLBACK_TEXT =
  "{{network_name}} collects this application solely to evaluate your funding request.";

export interface ConsentRenderInput {
  consentText: string;
  networkName: string;
  committeeNames: string;
  storageProvider: string;
  storageLocation: string;
  retentionMonths: number;
  privacyContactEmail: string;
}

/**
 * Renders a network's consent text with the platform's variables and splits
 * it into display paragraphs. Used by the apply page and by the apply route
 * when it must send the current wording back to a stale form.
 */
export function renderConsentParagraphs(input: ConsentRenderInput): string[] {
  const rendered = renderTemplate(input.consentText, {
    network_name: input.networkName,
    committee_names: input.committeeNames,
    storage_provider: input.storageProvider,
    storage_region: input.storageLocation,
    retention_months: input.retentionMonths,
    privacy_contact_email: input.privacyContactEmail,
  });

  return rendered
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\*\*(.*?)\*\*/g, "$1").trim())
    .filter(Boolean);
}
