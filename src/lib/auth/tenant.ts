import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { networks } from "@/db/schema";

export interface ResolvedNetwork {
  id: string;
  name: string;
  slug: string;
}

export function extractCandidateSlug(hostHeader: string | null | undefined): string | null {
  if (!hostHeader) return null;
  const hostname = hostHeader.split(":")[0]?.trim().toLowerCase() ?? "";
  if (!hostname || hostname === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    return null;
  }
  const parts = hostname.split(".");
  if (parts.length === 2 && parts[1] === "localhost") {
    return parts[0] || null;
  }
  if (parts.length >= 3) {
    return parts[0] || null;
  }
  return null;
}

/**
 * Base URL for links sent by email. It is always built from APP_URL, and the
 * request host only chooses between APP_URL and the network's own subdomain of it.
 */
export function resolveLinkBaseUrl(
  appUrl: string,
  networkSlug: string,
  hostHeader: string | null | undefined
): string {
  const base = new URL(appUrl);
  const networkHost = `${networkSlug}.${base.host}`.toLowerCase();
  if (hostHeader?.trim().toLowerCase() === networkHost) {
    return `${base.protocol}//${networkHost}`;
  }
  return base.origin;
}

/**
 * Resolves network_id for unauthenticated endpoints (/login, /apply).
 * Matches subdomain slug when present, otherwise falls back to the single
 * configured network (standard for single-network self-hosted deployments).
 */
export async function resolvePublicNetwork(
  hostHeader: string | null | undefined
): Promise<ResolvedNetwork | null> {
  const candidateSlug = extractCandidateSlug(hostHeader);
  if (candidateSlug) {
    const [matched] = await db
      .select({ id: networks.id, name: networks.name, slug: networks.slug })
      .from(networks)
      .where(eq(networks.slug, candidateSlug))
      .limit(1);
    if (matched) return matched;
  }

  const allNetworks = await db
    .select({ id: networks.id, name: networks.name, slug: networks.slug })
    .from(networks)
    .orderBy(asc(networks.createdAt))
    .limit(2);

  if (allNetworks.length === 1) {
    return allNetworks[0];
  }
  if (allNetworks.length > 1 && !candidateSlug) {
    return allNetworks[0];
  }
  return null;
}
