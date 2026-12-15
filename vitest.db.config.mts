import { defineConfig } from "vitest/config";

/** Database tests. They need the local Supabase stack: `pnpm db:start`. */
export default defineConfig({
  test: { include: ["tests/db/**/*.dbtest.ts"], testTimeout: 20_000, hookTimeout: 60_000 },
});
