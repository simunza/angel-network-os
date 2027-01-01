# S3/R2 Storage and Public Application Intake Design

**Date:** 2026-12-16
**Branch:** `feature/public-intake`
**Scope:** S3-compatible private storage (Cloudflare R2 in production, MinIO in local dev), magic-byte upload validation, public `/apply` intake form, `POST /api/apply` multipart handler, `application_received` email, and unit tests.

---

## 1. Local & Cloud S3 Storage

### 1.1 Infrastructure (`docker-compose.yml` & `.env.example`)
- Add `minio` (`minio/minio:latest`, bound to `127.0.0.1:9000` API and `127.0.0.1:9001` console) and a one-shot `minio-init` service (`minio/mc:latest`) that creates `angel-network-os` and `angel-network-os-backups` buckets idempotently on startup.
- Keep `STORAGE_*` environment variables S3-compatible so production/demo switches to Cloudflare R2 purely via `.env`. Add `STORAGE_FORCE_PATH_STYLE` (auto-enabled for `localhost`/`127.0.0.1` endpoints) and document local MinIO values in `.env.example`.

### 1.2 Storage Module (`src/lib/storage/`)
- `s3.ts`: Wraps `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`:
  - `putPrivateObject({ key, body, contentType })`
  - `getSignedDownloadUrl({ key, fileName, ttlSeconds })` (using `STORAGE_SIGNED_URL_TTL`, default `300`s, `ResponseContentDisposition: inline`)
  - `deletePrivateObject(key)`
- `validation.ts`:
  - `generateStorageKey(networkSlug)`: Returns `{networkSlug}/{randomUuid}` (never embeds company or original file names).
  - `validateUploadedFile(bytes, { field, maxSizeBytes, declaredMimeType, fileName })`:
    - Enforces `0 < bytes.byteLength <= maxSizeBytes` (25 MB max).
    - `deck`: requires `%PDF-` magic header (`0x25 0x50 0x44 0x46 0x2D`) and PDF MIME/extension.
    - `financials`: accepts PDF (`%PDF-`), `.xlsx` (`PK\x03\x04` ZIP signature + `.xlsx`/OOXML MIME), `.xls` (`D0 CF 11 E0 A1 B1 1A E1` OLE2 signature), or `.csv` (valid UTF-8 without NUL bytes, `.csv` or `text/csv`/`text/plain`).

---

## 2. Public Application Intake (`/apply` & `POST /api/apply`)

### 2.1 Tenant, Settings & Consent Rendering
- `/apply` resolves `network_id` via `resolvePublicNetwork(host)` inside a `<Suspense>` boundary (Next.js 16 `cacheComponents` safe).
- Loads `network_settings` (`settings`, `consentText`, `consentVersion`) and `committees` names.
- If `deals.intakeOpen === false`, renders `deals.intakeClosedMessage` instead of the form.
- Interpolates consent notice placeholders (`{{network_name}}`, `{{committee_names}}`, `{{retention_months}}`, `{{storage_provider}}`, `{{storage_region}}`, `{{privacy_contact_email}}`) and renders safe text paragraphs (no raw HTML injection).

### 2.2 Multipart Submission (`POST /api/apply`)
- Enforces IP + founder email rate limiting (`createRateLimiter`) and a hidden honeypot field (`website`, `aria-hidden="true"`, `tabIndex={-1}`).
- Validates `network_settings.deals.intakeOpen === true`.
- Validates form fields with `buildIntakeSchema(settings)` (`companyName`, `founderName`, `founderEmail`, `founderPhone`, `country`, `city`, `sector`, `stage`, `currency`, `askAmount`, `instrument`, `summary`, `consentAccepted: true`).
- Validates `deck` (required, ≤ `maxDeckSizeMb` MB) and `financials` (required when `financialStatementsRequired === true`).
- Uploads validated file(s) to private S3/MinIO bucket under random storage keys. If DB transaction fails after upload, cleans up uploaded objects in `catch`.
- Inside `db.transaction`:
  - Inserts `deals` row into the network's single `inbox` folder (`source: 'form'`, `consentVersion`, `consentedAt`).
  - Inserts `documents` rows (`kind: 'deck'`, optional `kind: 'financials'`, `uploadedBy: null`).
  - Writes `audit_logs` entry (`action: 'deal.submitted'`, `actorId: null`, `entityType: 'deal'`).
- Renders `application_received` template from `email_templates`, sends confirmation email via Resend or Mailpit SMTP (`src/lib/auth/mailer.ts` generalized into `src/lib/email/`), and inserts a `messages` row (`status: 'sent' | 'failed'`).
