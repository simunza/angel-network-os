import { z } from "zod";

export const DEVELOPMENT_SECRET = "dev-secret-change-me-at-least-32-chars";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(32).default(DEVELOPMENT_SECRET),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgres://angel:angel@127.0.0.1:5432/angel_network_os"),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  STORAGE_PROVIDER_LABEL: z.string().default("Cloudflare R2"),
  STORAGE_LOCATION_LABEL: z
    .string()
    .default("a location chosen by the storage provider"),
  STORAGE_SIGNED_URL_TTL: z.coerce.number().int().positive().default(300),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Angel Network OS <deals@example.org>"),
  EMAIL_REPLY_TO: z.string().email().default("coordinator@example.org"),
  MAIL_SMTP_URL: z.string().optional(),
  BACKUP_BUCKET: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  cachedEnv = envSchema.parse(process.env);
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

/** Signs session cookies. The default is public, so production refuses it. */
export function getAuthSecret(): string {
  const { AUTH_SECRET, NODE_ENV } = getEnv();
  if (NODE_ENV === "production" && AUTH_SECRET === DEVELOPMENT_SECRET) {
    throw new Error("Set AUTH_SECRET before running in production.");
  }
  return AUTH_SECRET;
}
