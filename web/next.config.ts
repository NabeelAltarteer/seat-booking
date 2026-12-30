import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '..'), // npm workspaces root
  // The browser only talks to this server, so the API needs no CORS setup.
  rewrites: async () => [{ source: '/api/:path*', destination: 'http://nginx:8080/:path*' }],
};

export default config;
