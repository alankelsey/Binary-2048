// Vite build for the free, API-free static edition (GitHub Pages, or /play/ on binary2048.com)
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = path.resolve(__dirname, "..");
const signInUrl = process.env.FREE_SIGNIN_URL ?? "https://binary2048.com/api/auth/signin";
const commit = (process.env.GITHUB_SHA ?? process.env.GIT_COMMIT ?? "dev").slice(0, 7);

export default defineConfig({
  root: __dirname,
  base: process.env.FREE_BASE ?? "./",
  plugins: [react()],
  resolve: { alias: { "@": repoRoot } },
  define: {
    "process.env.NEXT_PUBLIC_APP_COMMIT": JSON.stringify(commit),
    "process.env.FREE_SIGNIN_URL": JSON.stringify(signInUrl)
  },
  build: { outDir: path.join(repoRoot, process.env.FREE_OUT_DIR ?? "dist/free"), emptyOutDir: true }
});
