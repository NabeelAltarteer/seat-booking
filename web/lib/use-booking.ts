import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, callApi, type EventInfo, type Me, type Seat } from './api';

const EVENT_ID = 'summer-concert';
const POLL_MS = 1000; // seat statuses must be at most 2 seconds old

export const useEvent = () =>
  useQuery({
    queryKey: ['event'],
    queryFn: () => callApi<EventInfo>('visitor', `/events/${EVENT_ID}`),
    staleTime: Infinity,
  });

export const useSeats = (userId: string) =>
  useQuery({
    queryKey: ['seats', userId],
    queryFn: () => callApi<Seat[]>(userId, `/events/${EVENT_ID}/seats`),
    refetchInterval: POLL_MS,
  });

export const useMe = (userId: string) =>
  useQuery({
    queryKey: ['me', userId],
    queryFn: async () => {
      const me = await callApi<Me>(userId, '/me');
      // How far this device's clock is off, so the countdown follows the server.
      return { ...me, clockOffset: Date.parse(me.serverTime) - Date.now() };
    },
    refetchInterval: POLL_MS,
  });

/** Everything the user can do. After each action the page reads the new state at once. */
export function useActions(userId: string) {
  const queryClient = useQueryClient();
  const options = {
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['seats', userId] }),
        queryClient.invalidateQueries({ queryKey: ['me', userId] }),
      ]),
  };
  // When the connection drops we do not know if the server did the work. Hold and confirm
  // send an Idempotency-Key, so trying again is safe: the retry uses the same key.
  const retry = (failures: number, error: Error) =>
    failures < 2 && error instanceof ApiError && error.code === 'NETWORK';

  const hold = useMutation({
    ...options,
    retry,
    mutationFn: ({ seatIds, key }: { seatIds: string[]; key: string }) =>
      callApi(userId, `/events/${EVENT_ID}/holds`, {
        method: 'POST',
        body: { seatIds },
        idempotencyKey: key,
      }),
  });
  const confirm = useMutation({
    ...options,
    retry,
    // One hold can only be confirmed once, so its id is a good key.
    mutationFn: (holdId: string) =>
      callApi(userId, `/holds/${holdId}/confirm`, {
        method: 'POST',
        idempotencyKey: `confirm-${holdId}`,
      }),
  });
  const cancel = useMutation({
    ...options,
    mutationFn: (holdId: string) => callApi(userId, `/holds/${holdId}`, { method: 'DELETE' }),
  });
  const joinWaitlist = useMutation({
    ...options,
    mutationFn: (body: { section: string; count: number }) =>
      callApi(userId, `/events/${EVENT_ID}/waitlist`, { method: 'POST', body }),
  });
  const leaveWaitlist = useMutation({
    ...options,
    mutationFn: (entryId: string) => callApi(userId, `/waitlist/${entryId}`, { method: 'DELETE' }),
  });
  return { hold, confirm, cancel, joinWaitlist, leaveWaitlist };
}
