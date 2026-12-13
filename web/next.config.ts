import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// Secrets live in one .env at the repository root, shared with the Python
// pipeline. Load it from there so nothing is copied into web/. On Vercel no
// file is found and the variables come from the project settings instead.
// The walk upward also covers a git worktree nested inside the repository.
let dir = process.cwd();
for (let i = 0; i < 5; i++) {
  dir = join(dir, "..");
  const file = join(dir, ".env");
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

// The evaluator's prompt is one file at the repository root, used by both the
// app and the pipeline's tests (prompts/evaluator.md). It is read here, at
// build or start-up, so the app never carries its own copy.
let evaluatorPrompt = "";
dir = process.cwd();
for (let i = 0; i < 5 && !evaluatorPrompt; i++) {
  const file = join(dir, "prompts", "evaluator.md");
  if (existsSync(file)) evaluatorPrompt = readFileSync(file, "utf8").trim();
  dir = join(dir, "..");
}
if (!evaluatorPrompt) throw new Error("prompts/evaluator.md was not found above the app's folder");

const nextConfig: NextConfig = {
  devIndicators: false, // no Next.js badge over the demo
  env: { TRACE_EVALUATOR_PROMPT: evaluatorPrompt },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
