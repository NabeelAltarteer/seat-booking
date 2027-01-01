import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveHold } from '../lib/api';
import { useTexts } from '../lib/language-context';
import { useActions, useMe, useSeats } from '../lib/use-booking';
import { HoldPanel } from './hold-panel';
import { Notice, type NoticeContent } from './notice';
import { Panel } from './panel';
import { SeatIds } from './seat-ids';
import { SeatMap } from './seat-map';
import { WaitlistPanel } from './waitlist-panel';

const MAX_SEATS = 6;

export function BookingPanel({ userId }: { userId: string }) {
  const t = useTexts();
  const seatsQuery = useSeats(userId);
  const meQuery = useMe(userId);
  const { hold, confirm, cancel, joinWaitlist, leaveWaitlist } = useActions(userId);
  const [picked, setPicked] = useState<string[]>([]);
  const [notice, setNotice] = useState<NoticeContent | null>(null);

  const togglePicked = useCallback((seatId: string) => {
    setPicked((ids) => {
      if (ids.includes(seatId)) return ids.filter((id) => id !== seatId);
      return ids.length < MAX_SEATS ? [...ids, seatId] : ids;
    });
  }, []);

  const me = meQuery.data;
  useExpiryNotice(me?.activeHold, me?.clockOffset ?? 0, () => setNotice('holdEnded'));

  const seats = seatsQuery.data;
  if (!seats || !me) {
    const error = seatsQuery.error ?? meQuery.error;
    return error ? <Notice content={error} onClose={() => undefined} /> : <p>{t.loading}</p>;
  }

  // Somebody else may have taken a picked seat in the meantime.
  const isFree = new Set(seats.filter((s) => s.status === 'free').map((s) => s.seatId));
  const isBusy = [hold, confirm, cancel, joinWaitlist, leaveWaitlist].some((a) => a.isPending);
  const activeHold = me.activeHold;
  const selected = activeHold ? [] : picked.filter((id) => isFree.has(id));
  const connectionError = seatsQuery.error ?? meQuery.error;

  const report = { onError: setNotice, onSuccess: () => setNotice(null) };
  return (
    <>
      {connectionError && <p role="alert">{t.errors.NETWORK}</p>}
      {notice && <Notice content={notice} onClose={() => setNotice(null)} />}

      {activeHold ? (
        <HoldPanel
          hold={activeHold}
          clockOffset={me.clockOffset}
          isBusy={isBusy}
          onConfirm={() =>
            confirm.mutate(activeHold.holdId, { ...report, onSuccess: () => setNotice('booked') })
          }
          onCancel={() => cancel.mutate(activeHold.holdId, report)}
        />
      ) : (
        <Panel>
          <p>{t.chooseSeats}</p>
          <p>
            {t.selected}: <SeatIds ids={selected} />
          </p>
          <button
            disabled={isBusy || selected.length === 0}
            onClick={() =>
              hold.mutate(
                { seatIds: selected, key: crypto.randomUUID() },
                {
                  onError: setNotice,
                  onSuccess: () => {
                    setNotice(null);
                    setPicked([]);
                  },
                },
              )
            }
          >
            {t.hold}
          </button>
        </Panel>
      )}

      <SeatMap seats={seats} selected={selected} canPick={!activeHold} onToggle={togglePicked} />

      <WaitlistPanel
        sections={[...new Set(seats.map((seat) => seat.section))]}
        entries={me.waitlist}
        isBusy={isBusy}
        onJoin={(section, count) => joinWaitlist.mutate({ section, count }, report)}
        onLeave={(entryId) => leaveWaitlist.mutate(entryId, report)}
      />

      <Panel>
        <h2 className="text-xl font-bold">{t.bookings}</h2>
        {me.bookings.length === 0 && <p>{t.noBookings}</p>}
        <ul className="list-disc ps-6">
          {me.bookings.map((booking) => (
            <li key={booking.bookingId}>
              <SeatIds ids={booking.seatIds} />
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

/** Tells the user when a hold disappears because its time ran out, not by confirm or cancel. */
function useExpiryNotice(
  activeHold: ActiveHold | null | undefined,
  clockOffset: number,
  onExpired: () => void,
) {
  const previous = useRef<ActiveHold | null>(null);
  useEffect(() => {
    const last = previous.current;
    previous.current = activeHold ?? null;
    const now = Date.now() + clockOffset;
    if (last && last.holdId !== activeHold?.holdId && Date.parse(last.expiresAt) <= now) {
      onExpired();
    }
  });
}
