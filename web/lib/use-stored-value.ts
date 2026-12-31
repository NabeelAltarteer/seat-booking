import { useSyncExternalStore } from 'react';

const CHANGED = 'stored-value-changed';

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

/** A value kept in local storage. It is undefined while the page is rendered on the server. */
export function useStoredValue(key: string) {
  const value = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => localStorage.getItem(key),
    () => undefined,
  );
  const setValue = (next: string) => {
    localStorage.setItem(key, next);
    window.dispatchEvent(new Event(CHANGED));
  };
  return [value, setValue] as const;
}
