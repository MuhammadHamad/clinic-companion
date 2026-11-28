import { useCallback, useRef, useState, type SetStateAction } from 'react';

/**
 * Data that survives leaving a page. Coming back shows the last data straight away while the page
 * quietly reloads it, instead of a loading skeleton on every visit. Kept in memory only: it is gone
 * when the tab closes, and it is cleared on log out.
 */
const store = new Map<string, unknown>();

export const clearPageCache = () => store.clear();

/**
 * Like useState, but remembered under `key` (null: not remembered, e.g. before the clinic is known).
 * The third value says whether the starting value came from memory, so the page can skip its skeleton.
 */
export function useCachedState<T>(key: string | null, initial: T) {
  const keyRef = useRef(key);
  keyRef.current = key;
  const [startedFromCache] = useState(() => !!key && store.has(key));
  const [value, setValue] = useState<T>(() => (key && store.has(key) ? (store.get(key) as T) : initial));
  const set = useCallback((next: SetStateAction<T>) => {
    setValue((prev) => {
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      if (keyRef.current) store.set(keyRef.current, resolved);
      return resolved;
    });
  }, []);
  return [value, set, startedFromCache] as const;
}
