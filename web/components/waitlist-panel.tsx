import { useState } from 'react';
import type { WaitlistEntry } from '../lib/api';
import { useTexts } from '../lib/language-context';
import { Panel } from './panel';

interface WaitlistPanelProps {
  sections: string[];
  entries: WaitlistEntry[];
  isBusy: boolean;
  onJoin: (section: string, count: number) => void;
  onLeave: (entryId: string) => void;
}

export function WaitlistPanel({ sections, entries, isBusy, onJoin, onLeave }: WaitlistPanelProps) {
  const t = useTexts();
  const [section, setSection] = useState(sections[0] ?? '');
  const [count, setCount] = useState(1);
  const waiting = entries.filter((entry) => entry.status === 'waiting');
  return (
    <Panel>
      <h2 className="text-xl font-bold">{t.waitlist}</h2>
      <p>{t.waitlistHelp}</p>
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          onJoin(section, count);
        }}
      >
        <label>
          {t.section}{' '}
          <select value={section} onChange={(event) => setSection(event.target.value)}>
            {sections.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          {t.seats}{' '}
          <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button disabled={isBusy}>{t.joinWaitlist}</button>
      </form>
      <ul className="list-disc space-y-2 ps-6">
        {waiting.map((entry) => (
          <li key={entry.entryId}>
            {t.section} {entry.section} · {t.seats}: {entry.count} · {t.position}:{' '}
            <strong>{entry.position}</strong>{' '}
            <button disabled={isBusy} onClick={() => onLeave(entry.entryId)}>
              {t.leave}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
