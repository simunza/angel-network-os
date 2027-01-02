# Network settings

Anything that differs from one network to another lives here, not in code. The admin edits these in the Settings screen. General settings are stored per network in `network_settings` (see [schema.md](schema.md)), while folders, committees, and email templates live in their own normalized tables (`folders`, `committees`, `email_templates`). Server configuration such as API keys lives in `.env`, not here.

**MVP** means the admin can change the setting in the first release. **Fixed** means the MVP uses the default shown, and the setting becomes editable later.

## Identity

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Network name | Text | — (required at setup) | MVP |
| Short name | Text, up to 10 characters | — | MVP |
| Logo | Image upload (PNG or SVG) | None | MVP |
| Brand colour | Hex colour | `#1E4D3B` | MVP |
| Public website URL | URL | None | MVP |
| Default language | Locale code | `en` | Fixed |
| Time zone | IANA zone | `Africa/Lusaka` | MVP |

## Deals

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Currencies | List of ISO 4217 codes, one marked default | USD | MVP |
| Instruments | List of labels | Equity, SAFE, Convertible Note, Debt, Revenue-Share / Royalty | MVP |
| Sectors | List of labels | Agritech, Fintech, Health, Education, Energy, Logistics, Retail, Manufacturing, Other | MVP |
| Stages | List of labels | Idea, Pre-seed, Seed, Series A | MVP |
| Countries accepted | List of ISO 3166 codes, or "any" | Any | MVP |
| Maximum deck size | MB | 25 | Fixed |
| Financial statements required | Yes / no | No | MVP |
| Intake open | Yes / no, with a "closed" message | Open | MVP |
| Pledge-to-close target | Days | 14 | Fixed (used after the MVP) |

### Application questions *(planned)*

The core application fields are fixed, because matching, filters, and committee screens use them. The admin adds questions after them. Questions live in their own table, `application_questions`.

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Questions | Ordered list of up to 20: label, help text, type, required, staff only | None | MVP |

The types are short text, long text, number, yes or no, choose one, choose several, and web link. Archiving a question removes it from the form and keeps past answers.

Ask only what your network uses to decide, and check that your consent text covers it.

## Pipeline

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Folders (stages) | Ordered list: name, type, who decides (staff or one committee), scorecard criteria, visible to members | Inbox → Screening → Pipeline Committee Vote → Pitch Day → Due Diligence → Investment Committee → Invested / Rejected / On Hold | MVP |
| Scorecard criteria per stage | List of `{ key, label, description }`, each scored 1–5 (empty means no scorecard) | Screening: 3 criteria; committee stages: Team, Market, Product, Traction, Fit with the network | MVP |
| Rejection reasons | List of labels | Too early, Valuation, Outside mandate, Incomplete information, Other | MVP |
| Email sent on each stage change | Template per folder, or none | See "Email templates" | MVP |

Folder types: `inbox` (where new applications land; exactly one), `working`, `invested`, `rejected` (requires a reason), `on_hold`. A network must keep exactly one folder of each of the types `inbox`, `invested` and `rejected`. Each `working` stage says who decides it via `committee_id`: a named committee, or staff when `committee_id` is empty. Only `working` stages can be owned by a committee.

## Committees

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Committees | List: name, chair, members | Pipeline Committee, Investment Committee (optional — a network can have none) | MVP |
| Vote options | Proceed, Hold, Reject | — | Fixed |
| Individual votes visible to the committee | Only after the vote closes | — | Fixed |
| Hide documents until no conflict declared (`reviews.conflictBlocksDocuments`) | Yes / no | Yes (`true`) | MVP |

## Members and matching

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Matching fields | Sector, stage, currency | — | Fixed (ticket size and country later) |
| Soft-circle names visible to members by default | Yes / no (each angel can override) | No | MVP |

A deal matches an angel when the deal's sector, stage and currency are each in the angel's lists, or the angel chose "any" for that field.

## Portfolio

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Reporting cycle | Monthly, quarterly, half-yearly | Quarterly | MVP |
| Report due | Days after period end | 30 | MVP |
| KPI fields | List: label, type (number, currency, text) | Revenue, Customers, Headcount, Cash runway (months), Key updates | MVP |

## Email templates

Each template has a subject and a body in Markdown, with placeholders such as `{{company_name}}`, `{{founder_name}}`, `{{network_name}}`, `{{deal_link}}` and `{{reason}}`.

| Template | Sent when | MVP |
| :--- | :--- | :--- |
| `application_received` | A founder submits the form | MVP |
| `shortlisted` | Admin or analyst sends it after a move forward | MVP |
| `invited_to_pitch` | Admin or analyst sends it | MVP |
| `more_information` | Admin or analyst sends it | MVP |
| `clarification_request` *(planned)* | A question is sent to a founder. Names the committee, never the member who asked. Links to the platform and doesn't include the question | MVP |
| `clarification_answered` *(planned)* | A founder answers. Goes to staff and the committee, without the founder's contact details | MVP |
| `rejected` | Admin or analyst sends it after a move to Rejected | MVP |
| `invested` | Admin only sends it after a move to Invested | MVP |
| `deal_match_alert` | Admin alerts matched angels | MVP |
| `report_received` | A portfolio company submits a report | MVP |
| `report_due` | Reminder before a report is due | Later |
| `sign_in_link` | Someone asks for a magic link | MVP (wording only) |

## Consent

| Setting | Type | Default | MVP |
| :--- | :--- | :--- | :--- |
| Consent text on the application form | Markdown, versioned | The template in [consent-template.md](consent-template.md) | MVP |
| Keep rejected applications for | Months | 24 | MVP |

Each application stores the version of the consent text the founder agreed to.
