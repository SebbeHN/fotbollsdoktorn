import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    // Same variables as `npm run dev` (apps/api/.env), so tests hit the local database.
    env: loadEnv(mode, process.cwd(), ""),
  },
}));
