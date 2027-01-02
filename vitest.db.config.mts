import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/test/db/**/*.test.ts"],
    globalSetup: ["src/test/db/global-setup.ts"],
    fileParallelism: false,
    // Lets tests replace next/headers inside Better Auth's cookie plugin.
    server: { deps: { inline: ["better-auth"] } },
    env: {
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        "postgres://angel:angel@127.0.0.1:5432/angel_network_os_test",
      AUTH_SECRET: "test-secret-at-least-32-characters-long",
    },
  },
});
