/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["livekit-client"],
  webpack(config, { webpack }) {
    // The physics engine asks for a part of Node that a browser doesn't have, and does without it there
    config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:module$/, (resource) => { resource.request = "module"; }));
    config.resolve.fallback = { ...config.resolve.fallback, module: false };
    return config;
  },
  async headers() {
    return [
      {
        // Pictures and models of the car game: large, and with a new name whenever they change much
        source: "/drive/:folder(ground|sky|cars|map)/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
      },
      {
        // Recorded engines: a new recording always gets a new name
        source: "/drive/sound/:file(.+\\.flac)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/party-overlay.js",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Credentials", value: "true" },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,OPTIONS,PATCH,DELETE,POST,PUT" },
          { key: "Access-Control-Allow-Headers", value: "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization" },
        ],
      },
    ];
  },
};

export default nextConfig;
