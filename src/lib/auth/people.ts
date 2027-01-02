import { sql } from "drizzle-orm";
import type { Database } from "@/db";
import { authUsers } from "@/db/schema";

/**
 * Finds or creates the sign-in identity for an email address. Everything that
 * creates a user calls this first, in the same transaction.
 */
export async function ensureAuthUser(
  tx: Pick<Database, "insert">,
  email: string
): Promise<string> {
  const [row] = await tx
    .insert(authUsers)
    .values({ email: email.trim().toLowerCase() })
    .onConflictDoUpdate({
      target: authUsers.email,
      // Changes nothing, but makes Postgres return the existing row.
      set: { email: sql`excluded.email` },
    })
    .returning({ id: authUsers.id });
  return row.id;
}
