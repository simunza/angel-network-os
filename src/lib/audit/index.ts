import type { Database } from "@/db";
import { auditLogs } from "@/db/schema";

export type AuditExecutor = Pick<Database, "insert">;

export interface AuditLogInput {
  networkId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

const REDACTED_KEYS = new Set([
  "token",
  "tokenHash",
  "magicLink",
  "password",
  "secret",
  "body",
  "documentContent",
]);

function sanitizeMetadata(
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!metadata) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (!REDACTED_KEYS.has(key)) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/**
 * Append-only audit log writer. The application never updates or deletes audit_logs rows.
 */
export async function writeAuditLog(
  executor: AuditExecutor,
  input: AuditLogInput
): Promise<void> {
  await executor.insert(auditLogs).values({
    networkId: input.networkId,
    actorId: input.actorId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: sanitizeMetadata(input.metadata),
    ipAddress: input.ipAddress ?? null,
  });
}
