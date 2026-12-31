import { ApiError } from '../lib/api';
import { useTexts } from '../lib/language-context';
import { SeatIds } from './seat-ids';

/** What to tell the user: an error of the API, or one of the short messages. */
export type NoticeContent = Error | 'holdEnded' | 'booked';

export function Notice({ content, onClose }: { content: NoticeContent; onClose: () => void }) {
  const t = useTexts();
  const isError = content instanceof Error;
  return (
    <div role="alert" className={isError ? 'notice error' : 'notice'}>
      <span>
        {isError ? <ErrorText error={content} /> : t[content]}
      </span>
      <button onClick={onClose}>{t.close}</button>
    </div>
  );
}

function ErrorText({ error }: { error: Error }) {
  const t = useTexts();
  if (!(error instanceof ApiError)) return t.errors.INTERNAL_ERROR;
  return (
    <>
      {t.errors[error.code] ?? t.errors.INTERNAL_ERROR}{' '}
      {error.seatIds.length > 0 && <SeatIds ids={error.seatIds} />}
      {error.retryAfter !== null && (
        <>
          {t.waitSeconds}: <strong>{error.retryAfter}</strong>
        </>
      )}
    </>
  );
}
