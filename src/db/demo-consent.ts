/**
 * Consent wording that the seed writes for the Lakeside demo network.
 * It follows docs/consent-template.md, leaving out application questions
 * and founder sign-in, which aren't built yet.
 *
 * Kept in its own module (not seed.ts) so tests can import the text
 * without running the seed.
 */
export const DEMO_CONSENT_TEXT = `**{{network_name}}** collects the information in this form, and the files you upload, to decide whether to invite you to pitch to our members.

**Who sees it.** Our coordinator and investment analyst see everything. If your application moves forward, members of our {{committee_names}} see your company details and your documents. We show your email address and phone number only to our staff. Anyone who can open your documents can see contact details you put in them. When a deal is shared with our angel members, they see a summary and your pitch deck.

**Where it is kept.** On our own platform, run by {{network_name}}, with storage hosted by {{storage_provider}} in {{storage_region}}. Documents are never published, and links to them expire after a few minutes.

**How long we keep it.** If your application is not taken forward, we delete it {{retention_months}} months after the decision. If we invest, we keep your records for as long as the investment lasts and as the law requires.

**Your rights.** You can ask to see the information we hold about you, correct it, or have it deleted, by emailing {{privacy_contact_email}}. Deleting your application ends our consideration of it.

**Emails.** We will email you about your application's progress. We won't add you to marketing lists.`;
