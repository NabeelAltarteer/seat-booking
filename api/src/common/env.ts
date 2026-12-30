import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  PORT: z.coerce.number().default(3001),
});

export type Env = z.infer<typeof envSchema>;

/** Throws when a variable is missing or wrong, so the process does not start. */
export function parseEnv(source: Record<string, unknown> = process.env): Env {
  return envSchema.parse(source);
}
