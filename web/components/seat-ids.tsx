/** Seat ids always read left to right, also inside Arabic text. */
export function SeatIds({ ids }: { ids: string[] }) {
  return (
    <bdi dir="ltr" className="seat-ids">
      {ids.join(', ')}
    </bdi>
  );
}
