import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "exceljs", "postgres"],
  // Ship the original workbooks with the server functions (download + in-app re-import).
  outputFileTracingIncludes: {
    "/api/datasets/[name]": ["./data/source/**/*"],
    "/api/import": ["./data/source/**/*"],
    "/api/admin/reset": ["./data/source/**/*"],
    "/api/strategy/pdf": ["./public/fonts/**/*"],
  },
  poweredByHeader: false,
  agentRules: false,
};
export default nextConfig;
