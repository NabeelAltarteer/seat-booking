import { expect, test } from 'vitest';
import { api, newUser } from './helpers.js';

test('every response has the security headers and its own request id', async () => {
  const ok = await api(newUser(), 'GET', '/me');
  const notFound = await api(newUser(), 'GET', '/no-such-route');
  expect([ok.status, notFound.status]).toEqual([200, 404]);

  for (const { headers } of [ok, notFound]) {
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(headers.get('X-Request-Id')).toMatch(/^[0-9a-f]{32}$/);
    expect(headers.get('X-Powered-By')).toBeNull();
  }
  expect(ok.headers.get('X-Request-Id')).not.toBe(notFound.headers.get('X-Request-Id'));
});
