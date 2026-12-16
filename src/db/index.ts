import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  postgresClient?: postgres.Sql;
};

function createPostgresClient(): postgres.Sql {
  const { DATABASE_URL } = getEnv();
  return postgres(DATABASE_URL, {
    max: 10,
    idle_timeout: 20,
  });
}

export function getSql(): postgres.Sql {
  if (!globalForDb.postgresClient) {
    globalForDb.postgresClient = createPostgresClient();
  }
  return globalForDb.postgresClient;
}

export const db = drizzle(getSql(), { schema });
export type Database = typeof db;
