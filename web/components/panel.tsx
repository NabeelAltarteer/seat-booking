import type { ReactNode } from 'react';

interface PanelProps {
  children: ReactNode;
  /** An offer from the waitlist stands out, because it needs an answer in time. */
  isOffer?: boolean;
}

export function Panel({ children, isOffer = false }: PanelProps) {
  const look = isOffer ? 'border-3 border-green-700 bg-green-50' : 'border border-neutral-400';
  return <section className={`my-4 space-y-3 rounded-md p-3 ${look}`}>{children}</section>;
}
