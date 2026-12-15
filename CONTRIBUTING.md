# Contributing

Thank you for helping. This project is licensed under the [AGPLv3](LICENSE). By contributing, you agree that your contribution is released under the same license.

## Sign off every commit (DCO)

We use the [Developer Certificate of Origin](https://developercertificate.org/) instead of a contributor license agreement. Signing off means you confirm that you wrote the change, or have the right to submit it under this project's license.

Add the sign-off with `-s`:

```bash
git commit -s -m "Add rejection reasons to the screening folder"
```

This adds a line like `Signed-off-by: Your Name <you@example.com>` to the commit. Pull requests with unsigned commits can't be merged.

## Branches and pull requests

- `main` is always deployable. Nobody commits to it directly.
- Create a branch for each change: `feature/short-name`, `fix/short-name` or `docs/short-name`.
- Open a pull request into `main`. Keep it small enough to review in one sitting.
- Each pull request needs one approving review and passing checks.
- Squash-merge, with a commit message that says what changed and why.

## Rules for code

- **No network-specific code.** Anything that differs between networks (names, folders, committees, currencies, scorecards, email text) belongs in settings. See [docs/settings.md](docs/settings.md).
- **No real data.** Never commit real applications, member details, documents or exports from any network, including in tests and screenshots. Use the fictional demo network in [docs/demo-network.md](docs/demo-network.md).
- **No secrets.** Configuration goes in `.env`, which is never committed. Add new variables to `.env.example` with a placeholder value.
- **Every core table carries `network_id`.** See [docs/schema.md](docs/schema.md).
- **Database changes go through migrations.** Never edit a migration that has been merged; add a new one.
- **User-facing text goes in translation files,** not inline in components.
- **Permissions are checked on the server.** Hiding a button is not access control. See [docs/security.md](docs/security.md).

## Reporting security problems

Don't open a public issue for a security problem. Email the maintainers instead (the address is added before the first release).
