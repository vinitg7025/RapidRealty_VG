const path = require('path');

const isVercelProduction = process.env.VERCEL_ENV === 'production';
const assetPrefix =
  process.env.NEXT_PUBLIC_ASSET_PREFIX ||
  (isVercelProduction ? 'https://app.11estates.com' : undefined);

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  output: process.env.NEXT_OUTPUT_MODE,
  assetPrefix,
  productionBrowserSourceMaps: false,
  experimental: {
    outputFileTracingRoot: path.join(__dirname, '../'),
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    // Bypass Next.js/Vercel image optimization globally so pre-optimized assets (e.g. R2 .webp)
    // are served directly without consuming Vercel image transformations.
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: '**.r2.dev' },
      { protocol: 'https', hostname: '**.r2.cloudflarestorage.com' },
      { protocol: 'https', hostname: '**.blob.vercel-storage.com' },
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: '**' },
    ],
  },
  async headers() {
    const corsHeaders = [
      { key: 'Access-Control-Allow-Origin', value: '*' },
      { key: 'Access-Control-Allow-Methods', value: 'GET, HEAD, OPTIONS' },
      { key: 'Access-Control-Allow-Headers', value: 'Content-Type' },
    ];
    return [
      { source: '/_next/static/:path*', headers: corsHeaders },
      { source: '/local-uploads/:path*', headers: corsHeaders },
      { source: '/favicon.svg', headers: corsHeaders },
      { source: '/og-image.png', headers: corsHeaders },
    ];
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.output.filename = 'static/chunks/[name]-[contenthash:8].js';
      config.output.chunkFilename = 'static/chunks/[contenthash:16].js';
    }
    return config;
  },
};

module.exports = nextConfig;
