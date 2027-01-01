import { expect, test } from 'vitest';
import { api, newUser } from './helpers.js';

/** Sends many requests at once, as if they came from this address through a proxy. */
async function burst(address: string, count: number) {
  const user = newUser();
  const headers = { 'X-Forwarded-For': address };
  return Promise.all(
    Array.from({ length: count }, () => api(user, 'GET', '/me', undefined, headers)),
  );
}

// Addresses from the ranges for documentation, different in every run.
const randomAddress = (range: string) => `${range}.${1 + Math.floor(Math.random() * 254)}`;

test('one public address is limited, others and private addresses are not', async () => {
  const [limited, other, local] = await Promise.all([
    burst(randomAddress('203.0.113'), 400),
    burst(randomAddress('198.51.100'), 50),
    burst('192.168.1.20', 400),
  ]);
  const refused = limited.filter((response) => response.status === 429);
  expect(refused.length).toBeGreaterThan(0);
  expect(limited.length - refused.length).toBeGreaterThanOrEqual(100);
  expect(refused[0]!.body.error.code).toBe('TOO_MANY_REQUESTS');
  expect(refused[0]!.headers.get('Retry-After')).toBe('1');

  expect(other.every((response) => response.status === 200)).toBe(true);
  expect(local.every((response) => response.status === 200)).toBe(true);
});

test('HSTS is sent only when the visitor uses HTTPS', async () => {
  const hsts = async (protocol: string) => {
    const headers = { 'X-Forwarded-Proto': protocol };
    const response = await api(newUser(), 'GET', '/me', undefined, headers);
    return response.headers.get('Strict-Transport-Security');
  };
  expect(await hsts('https')).toBe('max-age=31536000');
  expect(await hsts('http')).toBeNull();
});
