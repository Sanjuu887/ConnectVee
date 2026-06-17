import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  transpilePackages: ["@livekit/components-react", "@livekit/components-core"],
  async redirects() {
    return [
      {
        source: "/",
        destination: "/meetings/collaborate",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
