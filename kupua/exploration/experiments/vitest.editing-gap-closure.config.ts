import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": resolve(import.meta.dirname, "../../src") } },
  test: { include: ["exploration/experiments/editing-gap-closure.test.ts"] },
});