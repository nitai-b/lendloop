import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Closest match to Convex's default (V8 isolate, Web APIs) runtime.
    environment: "edge-runtime",
    include: ["convex/**/*.test.ts"],
    server: { deps: { inline: ["convex-test"] } },
  },
});
