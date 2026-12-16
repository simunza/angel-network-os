import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://angel:angel@127.0.0.1:5432/angel_network_os",
  },
  strict: true,
  verbose: true,
});
