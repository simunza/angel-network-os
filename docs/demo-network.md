# Demo network: Lakeside Angel Network

The seed script creates this network. It is fictional: every person, company and figure below is made up. It is used for development, automated tests and demos to networks that are considering the platform.

Never replace these records with real data, even temporarily.

## Network settings

| Setting | Value |
| :--- | :--- |
| Name | Lakeside Angel Network (LAN) |
| Platform address | `localhost:3000` (or `demo.localhost:3000`) in development |
| Currencies | ZMW (default), USD, KES |
| Instruments | Equity, SAFE, Convertible Note, Debt, Revenue-Share / Royalty |
| Committees | Pipeline Committee, Investment Committee |
| Reporting cycle | Quarterly |
| Intake | Open |

Folders, in order: Inbox → Screening → Pipeline Committee Vote → Pitch Day → Due Diligence → Investment Committee → Invested / Rejected / On Hold. Pipeline Committee Vote is decided by the Pipeline Committee (5-criterion scorecard, `shortlisted` email template), and Investment Committee by the Investment Committee (5-criterion scorecard). Screening is decided by staff (3-criterion scorecard: Mandate, Team, Readiness). Pitch Day (`invited_to_pitch` email template) and Due Diligence are decided by staff with no scorecard. Invested links to `invested`, and Rejected links to `rejected`. Pitch Day and Investment Committee are visible to members. Lakeside's committees are an example: other networks can configure different committees, or none at all (staff-only).

Rejection reasons: Too early, Valuation, Outside mandate, Incomplete information, Other.

Application questions *(planned)*:

| Question | Type | Required |
| :--- | :--- | :--- |
| How many paying customers do you have? | Number | Yes |
| Have you raised money before? | Yes or no | Yes |
| What will you spend this investment on? | Long text | No |

## People

All email addresses use the reserved `example.org` domain, so no real mailbox ever receives demo email.

| Name | Role | Committees | Login |
| :--- | :--- | :--- | :--- |
| Chipo Mwale | Network Admin (coordinator) | — | `admin@example.org` |
| Daniel Phiri | Analyst | — | `analyst@example.org` |
| Ruth Tembo | Angel Member | Pipeline (chair), Investment | `ruth@example.org` |
| Joseph Lungu | Angel Member | Pipeline | `joseph@example.org` |
| Ama Mensah | Angel Member | Pipeline | `ama@example.org` |
| Peter Zulu | Angel Member | Investment (chair) | `peter@example.org` |
| Naledi Dube | Angel Member | Investment | `naledi@example.org` |
| Samuel Kariuki | Angel Member | Investment | `samuel@example.org` |
| Faith Mulenga | Angel Member | — | `faith@example.org` |
| Brian Sakala | Angel Member | — | `brian@example.org` |
| Esther Banda | Angel Member | — | `esther@example.org` |
| Grace Njobvu | Angel Member | — | `grace@example.org` |

Angel theses (used for matching):

| Angel | Sectors | Stages | Ticket (USD) | Currencies |
| :--- | :--- | :--- | :--- | :--- |
| Ruth Tembo | Agritech, Fintech | Seed | 5,000–25,000 | ZMW, USD |
| Joseph Lungu | Logistics, Retail | Pre-seed, Seed | 2,000–10,000 | ZMW |
| Ama Mensah | Health, Education | Seed, Series A | 10,000–50,000 | USD |
| Peter Zulu | Energy, Manufacturing | Seed, Series A | 20,000–100,000 | USD |
| Naledi Dube | Fintech | Pre-seed, Seed | 5,000–20,000 | USD, KES |
| Samuel Kariuki | Agritech, Logistics | Seed | 10,000–30,000 | KES, USD |
| Faith Mulenga | Health | Pre-seed | 1,000–5,000 | ZMW |
| Brian Sakala | Energy | Seed | 5,000–15,000 | ZMW, USD |
| Esther Banda | Education, Retail | Pre-seed, Seed | 2,000–8,000 | ZMW |
| Grace Njobvu | Any | Any | 1,000–5,000 | ZMW |

## Deals

At least one deal sits in every folder, and the set covers every currency and instrument.

| Company | Sector | Stage | Ask | Instrument | Folder | Notes for the demo |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| MaizeLink | Agritech | Seed | ZMW 1,200,000 | Equity | Inbox | Arrives live during the demo (scene 1). Not seeded. |
| PayKwacha | Fintech | Pre-seed | USD 40,000 | SAFE | Inbox | Unscreened. |
| SolarHub Kits | Energy | Seed | USD 150,000 | Convertible Note | Screening | Assigned to the analyst. |
| ClinicQ | Health | Seed | USD 80,000 | Equity | Screening | Missing financial statements. |
| CargoConnect | Logistics | Seed | KES 6,000,000 | Revenue-Share / Royalty | Pipeline Committee Vote | Vote open. Joseph has declared a conflict. |
| LearnLite | Education | Pre-seed | ZMW 300,000 | Debt | Pipeline Committee Vote | Two of three votes cast. |
| HarvestBox | Agritech | Seed | USD 90,000 | Equity | Pitch Day | Visible to members; staff decide with no scorecard. |
| GreenBrick | Manufacturing | Series A | USD 500,000 | Equity | Due Diligence | Deck and financials uploaded. |
| FarmLedger | Agritech | Seed | USD 120,000 | SAFE | Investment Committee | Soft-circles total USD 85,000 of 120,000. Ruth is syndicate lead. |
| ShopMtaa | Retail | Pre-seed | KES 2,500,000 | Equity | On Hold | Waiting for audited accounts. |
| QuickFuel | Energy | Idea | ZMW 50,000 | Equity | Rejected | Reason: Too early. Rejection email sent. |
| MediTrack | Health | Seed | USD 200,000 | Equity | Rejected | Reason: Outside mandate. |

## Portfolio

| Company | Sector | Invested | Amount | Instrument | Investing angels | Reports |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| AquaFresh Fisheries | Agritech | Mar 2025 | USD 60,000 | Equity | Ruth, Peter, Samuel | Up to date |
| KopaRide | Logistics | Sep 2025 | ZMW 900,000 | Convertible Note | Joseph, Brian, Esther | Last quarter overdue |
| TutorBox | Education | Jan 2026 | USD 25,000 | SAFE | Ama, Faith | Up to date. Uploads a new report live in scene 7. |

LearnLite's founder uses `learnlite@example.org` to answer a clarification in scene 4 *(planned)*.

Portfolio company logins: `aquafresh@example.org`, `koparide@example.org`, `tutorbox@example.org`.

## Files

The seed script uploads placeholder PDFs (a two-page deck and a one-page financial summary per deal), generated by the script itself. They must say "Fictional demo company" on every page.
