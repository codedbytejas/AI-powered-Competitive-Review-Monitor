import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { createGeminiMiddlewarePlugin, parseGeminiApiKeys } from "./server/gemini.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [
      react(),
      tailwindcss(),
      createGeminiMiddlewarePlugin(() => {
        const merged = { ...env, ...process.env } as Record<string, string | undefined>;
        return {
          apiKeys: parseGeminiApiKeys(merged),
          model: (merged.GEMINI_MODEL || "gemini-2.5-flash").trim(),
        };
      }),
    ],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  };
});
