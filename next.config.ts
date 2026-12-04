import type { NextConfig } from 'next';
import { BROWSER_DIRECT_ORIGINS, RELAY_ORIGIN } from './src/lib/connectors/browserOrigins';

const isProd = process.env.NODE_ENV === 'production';

const CLIENT_DIRECT_CONNECT_ORIGINS = [
  ...BROWSER_DIRECT_ORIGINS,
  // Optional local relay; only probed when the user enables it.
  RELAY_ORIGIN,
].join(' ');

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // Next's dev server needs eval for HMR; production bundles don't.
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "media-src 'self'",
  "font-src 'self' data:",
  `connect-src 'self' ${CLIENT_DIRECT_CONNECT_ORIGINS}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=()',
      },
      { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
      ...(isProd
        ? [
            {
              key: 'Strict-Transport-Security',
              value: 'max-age=63072000; includeSubDomains; preload',
            },
          ]
        : []),
    ];

    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
