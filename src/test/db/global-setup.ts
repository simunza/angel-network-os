import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const LOCAL_TEST_URL =
  "postgres://angel:angel@127.0.0.1:5432/angel_network_os_test";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? LOCAL_TEST_URL;
  const name = new URL(url).pathname.slice(1);
  // This setup drops the database, so refuse anything that isn't a test one.
  if (!/^\w+_test$/.test(name)) {
    throw new Error("The test database name must end in _test.");
  }
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${name}`);
  await admin.end();

  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "./src/db/migrations" });
  await client.end();
}
