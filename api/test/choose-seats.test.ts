import { expect, test } from 'vitest';
import { chooseSeats } from '../src/release/choose-seats.js';

const seats = (...ids: string[]) =>
  ids.map((id) => {
    const [, row, number] = id.split('-');
    return { id, row: Number(row), number: Number(number) };
  });

test.each([
  ['next to each other', ['A-1-1', 'A-1-3', 'A-1-4'], 2, ['A-1-3', 'A-1-4']],
  ['seat 9 and 10 in number order', ['A-1-10', 'A-1-9', 'A-1-2'], 2, ['A-1-9', 'A-1-10']],
  ['not across two rows', ['A-1-10', 'A-2-1', 'A-2-2'], 2, ['A-2-1', 'A-2-2']],
  ['any seats when none are adjacent', ['A-3-1', 'A-1-1', 'A-2-5'], 2, ['A-1-1', 'A-2-5']],
])('chooses %s', (_name, free, count, expected) => {
  expect(chooseSeats(seats(...free), count).map((seat) => seat.id)).toEqual(expected);
});
