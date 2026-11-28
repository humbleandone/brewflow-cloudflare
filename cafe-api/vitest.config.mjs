// Tests run INSIDE the Workers runtime (workerd) with real local D1, R2, KV and the
// Durable Object — the same bindings as wrangler.jsonc (class repo approach).
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          STAFF_TOKEN: "test-staff-token",
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
        },
      },
    })),
  ],
  test: { setupFiles: ["./test/apply-migrations.js"] },
});
