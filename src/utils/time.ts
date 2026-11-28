/** All daily reporting is done in India Standard Time regardless of device timezone. */
export const SHOP_TZ = 'Asia/Kolkata';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SHOP_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "YYYY-MM-DD" of the timestamp in Asia/Kolkata. */
export function dayKey(ts: number): string {
  return dayFormatter.format(new Date(ts));
}

/** Day keys for the last `n` days ending today, oldest first. */
export function lastDayKeys(now: number, n: number): string[] {
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i--) keys.push(dayKey(now - i * 86_400_000));
  return keys;
}

export function formatTime(ts: number): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: SHOP_TZ,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatDate(ts: number): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: SHOP_TZ,
    day: 'numeric',
    month: 'short',
  }).format(new Date(ts));
}

export function formatDayLabel(key: string, now: number): string {
  if (key === dayKey(now)) return 'Today';
  if (key === dayKey(now - 86_400_000)) return 'Yesterday';
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function shortWeekday(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Greeting based on Indian time of day. */
export function greetingKey(now: number): 'morning' | 'afternoon' | 'evening' {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TZ, hour: '2-digit', hour12: false }).format(new Date(now)),
  );
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}
