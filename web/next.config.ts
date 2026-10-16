import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (deploy/).
  output: "standalone",
  // Project guidance lives in the repo's CLAUDE.md; don't write AGENTS.md.
  agentRules: false,
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
