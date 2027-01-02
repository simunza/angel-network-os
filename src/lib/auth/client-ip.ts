import { isIP } from "node:net";

/** The visitor's address as the proxy reported it, or null if it isn't one. */
export function clientIp(forwardedFor: string | null | undefined): string | null {
  const first = forwardedFor?.split(",")[0]?.trim() ?? "";
  return isIP(first) ? first : null;
}
