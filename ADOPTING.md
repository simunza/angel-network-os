# Adopting Angel Network OS for your network

> **Draft.** This guide grows as the MVP is built. Steps marked *(planned)* don't work yet.

Each network runs its own copy of the software, on a server it controls. Your network holds its own data and is responsible for it under your local data protection law. The project supplies the software and never sees your data.

## What you need

- A small Linux server: 2 vCPU and 2–4 GB of RAM, about $6–$12 a month. Hetzner, DigitalOcean or any similar host works.
- A subdomain for the platform, for example `deals.yournetwork.org`. Your public website stays where it is and links to the platform.
- An S3-compatible storage bucket for pitch decks and reports (Cloudflare R2 by default), plus a second bucket for backups.
- An email sending account (Resend by default) with your domain verified.
- One named person who looks after updates and backups.

## Set up *(planned)*

1. Install Docker on the server.
2. Clone this repository and copy `.env.example` to `.env`. Fill in each value. Set `AUTH_SECRET` to a random string of at least 32 characters (changing `AUTH_SECRET` signs everyone out).
3. Configure your reverse proxy (Caddy, Nginx, Cloudflare, etc.) to pass the original `Host` header and **replace** `X-Forwarded-For` with the visitor's real IP address rather than appending to it — otherwise visitors can forge an address to get around sign-in rate limits.
4. Run `docker compose up -d`.
5. Allow the document viewer to fetch files from storage. In Cloudflare R2, open the bucket's Settings → CORS Policy and allow `GET` from the platform's own address, with `Range` as an allowed header. Don't allow `*` as the origin: it would let a page on any website read a document if it got hold of a signed link. See https://developers.cloudflare.com/r2/buckets/cors.
6. Open the platform, create the first admin account, and fill in your network's settings: name, logo, currencies, folders, committees, scorecard criteria and email templates. See [docs/settings.md](docs/settings.md).
7. Import your members and portfolio companies from CSV.
8. Adapt the consent wording in [docs/consent-template.md](docs/consent-template.md) and add it to your application form.

## Try it first with demo data *(planned)*

Run the seed script to create the fictional Lakeside Angel Network, with sample deals in every stage. See [docs/demo-network.md](docs/demo-network.md). Use it to show your committees how the platform works before you load real data.

## Moving from another tool *(planned)*

The platform imports CSV exports of members and portfolio companies (past deals and committee history import comes after the MVP). Replies sent by applicants to `EMAIL_REPLY_TO` go directly to the coordinator's mailbox and are not pulled into the deal timeline in MVP. Run the new platform alongside your old tool for one full committee cycle before you switch your application link.

## Before you go live

- [ ] Backups run every night, and you have restored one to check it works.
- [ ] The consent text on your application form has been reviewed for your country's data protection law.
- [ ] You know whether your network must register as a data controller.
- [ ] Only the people who need admin access have it.
