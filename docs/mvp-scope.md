# MVP scope

> **Confirmed,** and extended on 2027-01-01 with application questions, founder clarifications, and Better Auth. The [design](superpowers/specs/2027-01-01-founder-access-and-questions-design.md) has the reasons and the build order.

The MVP includes what the [demo script](demo-script.md) needs, plus a few foundations that are much harder to add later. Everything else waits until after the first network has seen the demo and given feedback.

Section numbers refer to the product requirements document.

## In the MVP

| Area | In the MVP | Why |
| :--- | :--- | :--- |
| 4.1 Sign-in | Magic-link login through Better Auth; admin imports members and portfolio companies by CSV; deal links open straight to the deal | Scenes 6 and 7. Setting up the demo network. |
| 4.2 Application form | Public form, deck upload, optional financial statements, consent, confirmation email, open/close intake | Scene 1 |
| Application questions | Up to 20 questions that the admin adds after the core fields | Scene 1. Each network screens on different things. |
| 4.3 Screening | Configurable folders, filters, rejection reasons, assigning an analyst, private notes | Scenes 2 and 3 |
| 4.4 Applicant email | Stage templates, sending from the deal page, timeline log | Scenes 2 and 3 |
| 4.5 Committee room | Conflict declarations, scorecards, votes, closing a vote, decision record export | Scene 4 |
| Clarifications | A committee question, released by staff; the founder signs in and answers in the platform | Scene 4. Keeps questions and answers on record, and committee members' email addresses hidden from founders. |
| 4.6 Document viewer | In-app PDF viewer, signed expiring links, view log | Scenes 2 and 4 |
| 4.7 Soft-circles | Indicative amounts, name visibility choice, progress bar, syndicate lead flag | Scene 6 |
| 4.8 Thesis matching | Angel profiles; matching on sector, stage and currency; alert email | Scene 5 |
| 4.9 Portfolio | Portfolio list, company logins, report upload and KPI form, overdue list, email to investors | Scene 7 |
| 4.11 Sharing | Copy WhatsApp summary | Scene 5. Small, and it sets the platform apart. |
| 4.13 Capital deployed | Running total from portfolio records, by currency | Scene 7. Calculated from data that already exists. |
| Foundations | `network_id` on every table, settings, audit log, translation files, migrations, nightly backup | Expensive to add later. |

## After the demo

| Feature | Section | Why it can wait |
| :--- | :--- | :--- |
| Rules-based fit score | 4.3 | Needs a network's real scoring rules. |
| Analyst drafts needing admin approval | 4.4 | The admin can send directly for now. |
| Bulk email to a whole folder | 4.4 | Single sends show the idea. |
| Data room with standard folders | 4.5 | Due Diligence can use ordinary deal documents for now. |
| On-platform NDA | 4.5 | Goes with the data room. |
| Pledge-to-close day count | 4.7 | Needs closing dates, which come with real use. |
| Monthly deal digest | 4.10 | Useful, but not needed to show the workflow. |
| Matching on ticket size and country | 4.8 | Needs a minimum-ticket field on deals and country data on angels. |
| File, conditional, and per-program application questions | 4.2 | Text and choice questions are enough to start. |
| Founder dashboard showing application status | 4.4 | Status emails cover it, and staff choose when to send them. |
| Expiring guest links | 4.11 | Cross-network sharing comes after one network is live. |
| Automatic report reminders | 4.9 | The overdue list shows who to chase. |
| Import of past deals and committee history | 4.12 | Members and portfolio import are enough to start. |
| Impact metrics export for funders | 4.13 | Each network defines its own metrics first. |

Everything in the PRD's "Out of scope" section stays out.
