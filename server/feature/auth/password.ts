import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (text: string) => createHash('sha256').update(text).digest();

/** Same time for a near miss and for a wild guess. */
export const samePassword = (given: string, expected: string): boolean =>
  timingSafeEqual(digest(given), digest(expected));

const MAX_TRIES = 5;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * Five tries per address, then a quarter of an hour of refusals. Kept in
 * memory: the app runs in one container, and a restart only resets the count.
 */
export const makeTries = (now: () => number = Date.now) => {
  const tries = new Map<string, { count: number; readonly until: number }>();
  return {
    /** Counts a try; false when the address has none left. */
    take: (address: string): boolean => {
      for (const [key, { until }] of tries) {
        if (until <= now()) tries.delete(key);
      }
      const entry = tries.get(address) ?? {
        count: 0,
        until: now() + WINDOW_MS,
      };
      if (entry.count >= MAX_TRIES) return false;
      entry.count += 1;
      tries.set(address, entry);
      return true;
    },
    forget: (address: string): void => {
      tries.delete(address);
    },
  };
};

export type Tries = ReturnType<typeof makeTries>;
