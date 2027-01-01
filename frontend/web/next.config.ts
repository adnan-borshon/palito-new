import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    const origin = process.env.PALITO_API_ORIGIN;
    if (!origin) return [];
    const url = new URL(origin);
    const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (
      url.origin !== origin ||
      !['http:', 'https:'].includes(url.protocol) ||
      (process.env.NODE_ENV === 'production' && url.protocol !== 'https:' && !isLoopback)
    ) {
      throw new Error('Invalid PALITO_API_ORIGIN');
    }
    return [{ source: '/api/v1/:path*', destination: `${origin}/api/v1/:path*` }];
  },
  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ];
    return [
      { source: '/:path*', headers: securityHeaders },
      ...['/care', '/operations', '/finance', '/inbox', '/profile'].map(source => ({
        source, headers: [{ key: 'Permissions-Policy', value: `camera=${source === '/care' ? '(self)' : '()'}, microphone=(self), geolocation=()` }],
      })),
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/images/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
  transpilePackages: ['@palito/shared'],
  experimental: {
    optimizePackageImports: ['lucide-react', '@palito/shared'],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
