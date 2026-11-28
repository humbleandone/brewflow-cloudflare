import { applyD1Migrations, env } from "cloudflare:test";

// Same SQL files as `wrangler d1 migrations apply` — the test database matches production.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
