# Angel Network OS

Open-source software for running an angel investor network: the application pipeline, investment committees, member deal flow and portfolio reporting. It is built for networks that run on volunteer committees and small staff teams, and that work in more than one currency.

Each network hosts its own instance. The target running cost is under $15 a month on a single small server.

> **Status:** pre-alpha. The MVP is being built now. Nothing here is ready for real deal data yet.

## What it does

- **Application intake:** a public form for founders, with confirmation emails.
- **Screening pipeline:** configurable folders, structured rejection reasons and applicant status emails.
- **Committee room:** conflict-of-interest declarations, scorecards, votes and decision records for minutes.
- **Member deal flow:** angel profiles with an investment thesis, deal matching and soft-circle commitments.
- **Portfolio reporting:** portfolio companies upload periodic reports and KPIs.
- **Built for the network, not for one VC firm:** several committees, several currencies and instruments such as debt and revenue share.

See [docs/mvp-scope.md](docs/mvp-scope.md) for what the first release includes.

## Stack

Next.js (App Router, TypeScript), Tailwind CSS, PostgreSQL with Drizzle ORM, magic-link login, S3-compatible storage (Cloudflare R2 by default), Resend for email, and Docker Compose for deployment.

## Documentation

| Document | What it covers |
| :--- | :--- |
| [docs/demo-script.md](docs/demo-script.md) | The end-to-end walk-through the MVP must support. It is also the acceptance test. |
| [docs/mvp-scope.md](docs/mvp-scope.md) | Which features are in the MVP and which come later. |
| [docs/demo-network.md](docs/demo-network.md) | The fictional network the seed script creates. |
| [docs/settings.md](docs/settings.md) | What each network can configure. |
| [docs/schema.md](docs/schema.md) | Database tables and relationships. |
| [docs/security.md](docs/security.md) | Roles, permissions and document access rules. |
| [docs/consent-template.md](docs/consent-template.md) | Consent wording for the application form, for each network to adapt. |
| [ADOPTING.md](ADOPTING.md) | How a network sets up its own instance. |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute, including the sign-off rule. |

## License

[GNU Affero General Public License v3.0](LICENSE). You may run, change and share this software. If you run a changed version as a service for others, you must publish your changes under the same license.
