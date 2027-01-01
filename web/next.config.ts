import path from 'node:path';
import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Content-Security-Policy',
    // Next.js starts the page with inline scripts, and its development mode needs eval.
    value: `default-src 'self'; script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`,
  },
];

const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: '/((?!api/).*)', headers: securityHeaders }],
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '..'), // npm workspaces root
  // The browser only talks to this server, so the API needs no CORS setup.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://nginx:8080/:path*' }],
};

export default config;
