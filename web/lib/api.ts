export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'SEAT_UNAVAILABLE'
  | 'ACTIVE_HOLD_EXISTS'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'RATE_LIMITED'
  | 'TOO_MANY_REQUESTS'
  | 'HOLD_NOT_FOUND'
  | 'HOLD_EXPIRED'
  | 'HOLD_NOT_ACTIVE'
  | 'ALREADY_ON_WAITLIST'
  | 'ALREADY_OFFERED'
  | 'WAITLIST_ENTRY_NOT_FOUND'
  | 'EVENT_NOT_FOUND'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'NETWORK';

export interface EventInfo {
  id: string;
  name: string;
  startsAt: string;
  timezone: string;
  sections: string[];
}

export type SeatStatus = 'free' | 'held' | 'booked' | 'mine';

export interface Seat {
  seatId: string;
  section: string;
  row: number;
  number: number;
  status: SeatStatus;
}

export interface ActiveHold {
  holdId: string;
  seatIds: string[];
  expiresAt: string;
  fromWaitlist: boolean;
}

export interface WaitlistEntry {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting' | 'offered';
  position: number | null;
}

export interface Me {
  activeHold: ActiveHold | null;
  bookings: { bookingId: string; seatIds: string[] }[];
  waitlist: WaitlistEntry[];
  serverTime: string;
}

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly seatIds: string[] = [],
    readonly retryAfter: number | null = null,
  ) {
    super(code);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
}

/** Calls the API as this user. Throws an ApiError for every failure. */
export async function callApi<T>(
  userId: string,
  path: string,
  { method = 'GET', body, idempotencyKey }: RequestOptions = {},
): Promise<T> {
  // A header cannot carry Arabic letters, so the name is percent-encoded. The API decodes it.
  const headers: Record<string, string> = { 'X-User-Id': encodeURIComponent(userId) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: JSON.stringify(body) });
  } catch {
    throw new ApiError('NETWORK');
  }
  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => null); // a proxy error is not JSON
  if (response.ok) return data as T;
  throw new ApiError(
    data?.error?.code ?? 'INTERNAL_ERROR',
    data?.error?.unavailable,
    Number(response.headers.get('Retry-After')) || null,
  );
}
