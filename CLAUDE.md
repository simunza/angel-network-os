@AGENTS.md

# Project rules

Angel Network OS is open-source software that any angel network can run on its own server. Read [docs/mvp-scope.md](docs/mvp-scope.md), [docs/schema.md](docs/schema.md) and [docs/security.md](docs/security.md) before changing features, tables or permissions.

## Data and multi-network rules

- Every table has a `network_id`, except the three Better Auth identity tables (`auth_users`, `auth_accounts`, `auth_verifications`), which only the auth module reads. Every query is scoped by the `network_id` from the signed-in user's session, never from the URL or request body.
- Network-specific values (folders, scorecards, rejection reasons, currencies, wording) live in settings, not in code.
- Permission checks happen on the server, in the one permission module that every route and server action calls. Hiding a button is never the only check.
- The audit log is append-only.
- Documents are served only through signed links that expire.
- Schema changes go through Drizzle migrations.

## What never goes in this repository

- Real data from any network: no names, emails, deals, exports or documents. Use the fictional Lakeside Angel Network in [docs/demo-network.md](docs/demo-network.md) and `example.org` addresses.
- Secrets. `.env` stays local; add new variables to `.env.example` with a placeholder.

## Commits

- Every commit is signed off under the Developer Certificate of Origin: `git commit -s`. See [CONTRIBUTING.md](CONTRIBUTING.md).
- Work on a `feature/`, `fix/` or `docs/` branch and merge to `main` through a pull request.

## Local development

- Node 24 or later (`.nvmrc`), PostgreSQL 17 through `docker compose up -d`.
- Check changes with `npm run lint` and `npm run build`.
- For HTML, CSS and client-side JavaScript, use the `modern-web-guidance` skill in `.claude/skills/` before writing the code.
