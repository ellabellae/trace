import { existsSync } from "node:fs";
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

const nextConfig: NextConfig = {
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
