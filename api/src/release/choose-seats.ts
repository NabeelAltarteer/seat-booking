export interface FreeSeat {
  id: string;
  row: number;
  number: number;
}

/**
 * R7: seats next to each other in one row when possible, otherwise the first free seats.
 * The caller makes sure there are at least `count` seats.
 */
export function chooseSeats(freeSeats: FreeSeat[], count: number): FreeSeat[] {
  const sorted = [...freeSeats].sort((a, b) => a.row - b.row || a.number - b.number);

  for (let start = 0; start + count <= sorted.length; start++) {
    const group = sorted.slice(start, start + count);
    const first = group[0]!;
    // Seats are sorted and unique, so if the last one is count - 1 further, there is no gap.
    const last = group[count - 1]!;
    if (last.row === first.row && last.number - first.number === count - 1) return group;
  }
  return sorted.slice(0, count);
}
