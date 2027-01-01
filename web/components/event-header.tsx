import { useTexts } from '../lib/language-context';
import { useEvent } from '../lib/use-booking';

/** For example: "Sun 20 June, 21:00 (Asia/Amman 20:00)". The first time is the viewer's own. */
export function formatStart(startsAt: string, eventZone: string, locale: string): string {
  const date = new Date(startsAt);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(date);
  const time = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;

  const day = `${part({ weekday: 'short' })} ${part({ day: 'numeric', month: 'long' })}`;
  const comma = locale.startsWith('ar') ? '،' : ',';
  return `${day}${comma} ${part(time)} (${eventZone} ${part({ ...time, timeZone: eventZone })})`;
}

export function EventHeader() {
  const t = useTexts();
  const { data: event, error } = useEvent();
  if (error) return <p role="alert">{t.errors.NETWORK}</p>;
  if (!event) return <p>{t.loading}</p>;
  return (
    <header className="mb-3 space-y-3">
      <h1 className="text-3xl font-bold">
        <bdi>{event.name}</bdi>
      </h1>
      <p>
        <time dateTime={event.startsAt}>
          {formatStart(event.startsAt, event.timezone, t.locale)}
        </time>
      </p>
    </header>
  );
}
