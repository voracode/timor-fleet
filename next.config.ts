import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Prisma client + pg must stay external to the server bundle.
  serverExternalPackages: ["pg", "@prisma/client", "@prisma/adapter-pg"],
};

export default withNextIntl(nextConfig);
