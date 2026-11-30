// Vite build for the free, API-free static edition (served from GitHub Pages)
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = path.resolve(__dirname, "..");
const commit = (process.env.GITHUB_SHA ?? process.env.GIT_COMMIT ?? "dev").slice(0, 7);

export default defineConfig({
  root: __dirname,
  base: "./",
  plugins: [react()],
  resolve: { alias: { "@": repoRoot } },
  define: { "process.env.NEXT_PUBLIC_APP_COMMIT": JSON.stringify(commit) },
  build: { outDir: path.join(repoRoot, "dist/free"), emptyOutDir: true }
});
