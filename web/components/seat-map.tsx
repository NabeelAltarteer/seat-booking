import { memo } from 'react';
import type { Seat } from '../lib/api';
import { useTexts } from '../lib/language-context';

interface SeatMapProps {
  seats: Seat[];
  selected: string[];
  /** False while the user has a hold: only one at a time is allowed. */
  canPick: boolean;
  onToggle: (seatId: string) => void;
}

const STATUSES = ['free', 'selected', 'mine', 'held', 'booked'] as const;

const SEAT = 'size-7 rounded border text-xs';
const LOOKS = {
  free: 'border-neutral-600 bg-white',
  selected: 'border-neutral-600 bg-blue-700 text-white',
  mine: 'border-2 border-green-700 bg-green-300',
  held: 'border-neutral-600 bg-amber-200',
  booked: 'border-neutral-600 bg-neutral-600 text-white',
};

export function SeatMap({ seats, selected, canPick, onToggle }: SeatMapProps) {
  const t = useTexts();
  const sections = [...new Set(seats.map((seat) => seat.section))];
  return (
    <section aria-label={t.seats}>
      <ul className="my-4 flex flex-wrap gap-4">
        {STATUSES.map((status) => (
          <li key={status}>
            <span className={`inline-block align-middle ${SEAT} ${LOOKS[status]}`} aria-hidden />{' '}
            {t.status[status]}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-6">
        {sections.map((section) => (
          <div key={section}>
            <h3 className="mb-1 font-bold">
              {t.section} {section}
            </h3>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((row) => (
              <div key={row} className="mb-[3px] flex gap-[3px]">
                <span className="w-6 text-neutral-600" title={`${t.row} ${row}`}>
                  {row}
                </span>
                {seats
                  .filter((seat) => seat.section === section && seat.row === row)
                  .map((seat) => (
                    <SeatButton
                      key={seat.seatId}
                      seat={seat}
                      isSelected={selected.includes(seat.seatId)}
                      canPick={canPick}
                      onToggle={onToggle}
                    />
                  ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

interface SeatButtonProps {
  seat: Seat;
  isSelected: boolean;
  canPick: boolean;
  onToggle: (seatId: string) => void;
}

/** Memoized: the page polls every second and most of the 500 seats do not change. */
const SeatButton = memo(function SeatButton({
  seat,
  isSelected,
  canPick,
  onToggle,
}: SeatButtonProps) {
  const t = useTexts();
  const look = isSelected ? 'selected' : seat.status;
  return (
    <button
      className={`${SEAT} p-0 disabled:opacity-100 ${LOOKS[look]}`}
      disabled={!canPick || seat.status !== 'free'}
      aria-pressed={isSelected}
      aria-label={`${seat.seatId} ${t.status[look]}`}
      title={`${seat.seatId} ${t.status[look]}`}
      onClick={() => onToggle(seat.seatId)}
    >
      {seat.number}
    </button>
  );
});
