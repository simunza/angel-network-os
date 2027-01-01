import { createHash, randomBytes } from "node:crypto";

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const PLACEHOLDER_ORIGIN = "http://internal.invalid";

/**
 * Returns a same-site path to redirect to after sign-in, or "/".
 * The value is parsed the way a browser parses it, because browsers treat
 * backslashes as slashes, drop tabs and newlines, and resolve dot segments.
 */
export function sanitizeNextPath(nextParam: string | null | undefined): string {
  const trimmed = nextParam?.trim();
  if (!trimmed?.startsWith("/") || !URL.canParse(trimmed, PLACEHOLDER_ORIGIN)) {
    return "/";
  }
  const url = new URL(trimmed, PLACEHOLDER_ORIGIN);
  if (url.origin !== PLACEHOLDER_ORIGIN || url.pathname.startsWith("//")) {
    return "/";
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
