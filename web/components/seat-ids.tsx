/** Seat ids always read left to right, also inside Arabic text. */
export function SeatIds({ ids }: { ids: string[] }) {
  return <bdi dir="ltr">{ids.join(', ')}</bdi>;
}
