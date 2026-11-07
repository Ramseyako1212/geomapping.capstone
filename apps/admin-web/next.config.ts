import type { NextConfig } from "next";
import fs from "fs";
import path from "path";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const repoRoot = path.join(__dirname, "..", "..");
const inMonorepo =
  path.resolve(repoRoot) !== path.parse(__dirname).root &&
  fs.existsSync(path.join(repoRoot, "package.json"));

const rawEnvApi = process.env.BACKEND_ORIGIN || process.env.NEXT_PUBLIC_API_URL || "";
const isLocalEnvApi =
  rawEnvApi.includes("localhost") ||
  rawEnvApi.includes("127.0.0.1") ||
  rawEnvApi.includes("0.0.0.0");

const remoteBackendOrigin =
  rawEnvApi && !isLocalEnvApi
    ? rawEnvApi.replace(/\/api\/?$/, "")
    : "https://geomapping-capstone.onrender.com";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: inMonorepo ? repoRoot : __dirname,
  devIndicators: false,
  ...(inMonorepo ? { turbopack: { root: repoRoot } } : {}),
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok.app", "*.trycloudflare.com", "*.loca.lt"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${remoteBackendOrigin}/api/:path*`,
      },
      {
        source: "/health",
        destination: `${remoteBackendOrigin}/health`,
      },
      {
        source: "/download/:path*",
        destination: `${remoteBackendOrigin}/download/:path*`,
      },
    ];
  },
};

export default nextConfig;
