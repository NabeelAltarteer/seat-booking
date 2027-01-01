import { useEffect, useState } from 'react';
import type { ActiveHold } from '../lib/api';
import { useTexts } from '../lib/language-context';
import { Panel } from './panel';
import { SeatIds } from './seat-ids';

interface HoldPanelProps {
  hold: ActiveHold;
  clockOffset: number;
  isBusy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** The active hold, or the offer from the waitlist, with its countdown. */
export function HoldPanel({ hold, clockOffset, isBusy, onConfirm, onCancel }: HoldPanelProps) {
  const t = useTexts();
  return (
    <Panel isOffer={hold.fromWaitlist}>
      <h2 className="text-xl font-bold" role={hold.fromWaitlist ? 'alert' : undefined}>
        {hold.fromWaitlist ? t.offerTitle : t.holdTitle}
      </h2>
      <p>
        <SeatIds ids={hold.seatIds} />
      </p>
      <p>
        {t.timeLeft}: <Countdown expiresAt={hold.expiresAt} clockOffset={clockOffset} />
      </p>
      <button disabled={isBusy} onClick={onConfirm}>
        {t.confirm}
      </button>{' '}
      <button disabled={isBusy} onClick={onCancel}>
        {t.cancel}
      </button>
    </Panel>
  );
}

function Countdown({ expiresAt, clockOffset }: { expiresAt: string; clockOffset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((Date.parse(expiresAt) - now - clockOffset) / 1000));
  const seconds = String(left % 60).padStart(2, '0');
  return (
    <strong dir="ltr" className="text-2xl tabular-nums">
      {Math.floor(left / 60)}:{seconds}
    </strong>
  );
}
