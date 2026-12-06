import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fluent UI v9 (Griffel) necesita transpilarse para SSR en App Router
  transpilePackages: ["@fluentui/react-components"],
};

export default nextConfig;
