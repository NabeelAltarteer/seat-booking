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

export function SeatMap({ seats, selected, canPick, onToggle }: SeatMapProps) {
  const t = useTexts();
  const sections = [...new Set(seats.map((seat) => seat.section))];
  return (
    <section aria-label={t.seats}>
      <ul className="legend">
        {STATUSES.map((status) => (
          <li key={status}>
            <span className={`seat ${status}`} aria-hidden /> {t.status[status]}
          </li>
        ))}
      </ul>
      <div className="sections">
        {sections.map((section) => (
          <div key={section} className="section">
            <h3>
              {t.section} {section}
            </h3>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((row) => (
              <div key={row} className="row">
                <span className="row-label" title={`${t.row} ${row}`}>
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
      className={`seat ${look}`}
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
