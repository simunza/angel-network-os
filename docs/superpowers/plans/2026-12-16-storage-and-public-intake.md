# S3/R2 Storage and Public Application Intake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add S3-compatible private storage (AWS SDK v3 for Cloudflare R2 and local MinIO), magic-byte file validation, transactional `/apply` + `POST /api/apply` public application intake, `application_received` confirmation emails, and unit tests.

**Architecture:** Unauthenticated `/apply` resolves `network_id` from the request host inside a Next.js 16 `<Suspense>` boundary and renders fields from `network_settings`. Submissions post `multipart/form-data` to `POST /api/apply`, which enforces rate limits and a honeypot, sniffs file magic bytes before uploading to private R2/MinIO storage with random keys, writes `deals` + `documents` + `audit_logs` transactionally, and sends + logs `application_received`.

**Tech Stack:** Next.js `16.5.1`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, Drizzle ORM, PostgreSQL 17, MinIO (dev), Resend / Nodemailer + Mailpit, Zod, Vitest.

---

### Task 1: Install AWS SDK packages, add MinIO to Docker Compose, and update env config
- **Files:** `package.json`, `docker-compose.yml`, `.env.example`, `src/lib/env.ts`
- Install `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`.
- Add `minio` + `minio-init` to `docker-compose.yml` and start containers (`docker-compose up -d`).
- Update `.env.example` and `src/lib/env.ts` (`STORAGE_FORCE_PATH_STYLE`, `STORAGE_PROVIDER_LABEL`), and add local MinIO `STORAGE_*` defaults to `.env` if still placeholders.

### Task 2: Storage validation and S3 client (TDD)
- **Files:** `src/lib/storage/__tests__/validation.test.ts`, `src/lib/storage/validation.ts`, `src/lib/storage/s3.ts`
- Write failing Vitest tests for `generateStorageKey`, `validateUploadedFile` (PDF magic bytes, XLSX ZIP bytes, XLS OLE2 bytes, CSV UTF-8, spoofed EXE/HTML rejection, 25 MB size limit).
- Implement `validation.ts` and `s3.ts` (`putPrivateObject`, `getSignedDownloadUrl`, `deletePrivateObject`), verify tests pass.

### Task 3: Email template renderer and intake validation schema (TDD)
- **Files:** `src/lib/email/templates.ts`, `src/lib/email/send.ts`, `src/lib/email/__tests__/templates.test.ts`, `src/lib/deals/intake.ts`, `src/lib/deals/__tests__/intake.test.ts`
- Refactor/extend mailer into `src/lib/email/send.ts` (`sendTransactionalEmail`) while keeping `src/lib/auth/mailer.ts` working cleanly.
- Write failing tests for template interpolation (`{{company_name}}`, `{{founder_name}}`, `{{network_name}}`), consent placeholder interpolation, and `buildIntakeSchema(settings)` (validating currencies, instruments, sectors, stages, countriesAccepted, numeric `askAmount`, consent checkbox).
- Implement modules and verify tests pass.

### Task 4: Public `/apply` page, `POST /api/apply` route handler, i18n, and navigation
- **Files:** `src/messages/en.json`, `src/app/apply/page.tsx`, `src/app/apply/apply-form.tsx`, `src/app/api/apply/route.ts`, `src/app/login/page.tsx`, `src/app/page.tsx`
- Search `modern-web-guidance` for accessible file upload / select patterns if needed; apply `forms`, `validate-input-after-interaction`, and `accessibility` rules.
- Implement `POST /api/apply` (rate limit, honeypot, intake-open check, Zod + magic-byte validation, private S3 upload with cleanup on DB failure, transactional `deals` + `documents` + `audit_logs`, `application_received` email + `messages` row).
- Implement `/apply` SSR shell (`<Suspense>`) + client `ApplyForm` with instant validation feedback and submission confirmation screen.
- Add a clean link to `/apply` from `/login` and `/` so users can reach the intake form directly.

### Task 5: Full verification and PR preparation
- Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.
- Commit with DCO (`git commit -s`), push `feature/public-intake`, open PR against `main`, and verify CI passes.
