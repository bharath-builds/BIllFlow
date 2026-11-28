let fallbackCounter = 0;

/** Collision-resistant id; uses crypto.randomUUID where the browser offers it. */
export function newId(prefix: string): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID().slice(0, 13)}`;
  fallbackCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${fallbackCounter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
