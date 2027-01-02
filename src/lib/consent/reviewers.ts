import { and, asc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { committees, folders } from "@/db/schema";

/**
 * Fills {{committee_names}} in the consent text. A network whose staff decide
 * every stage has no committees, so the text says "staff", which is true.
 */
export function formatReviewers(names: string[], locale: string): string {
  if (names.length === 0) return "staff";
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
}

/** Names of the committees that own a stage. Others never see an application. */
export async function loadReviewerNames(
  executor: Pick<Database, "selectDistinct">,
  networkId: string
): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ name: committees.name, position: committees.position })
    .from(committees)
    .innerJoin(
      folders,
      and(eq(folders.committeeId, committees.id), eq(folders.networkId, networkId))
    )
    .where(eq(committees.networkId, networkId))
    .orderBy(asc(committees.position), asc(committees.name));
  return rows.map((row) => row.name);
}
