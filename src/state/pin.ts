/**
 * Owner PIN lock for this device. The PIN is stored only as a salted SHA-256 hash in the
 * shop's settings on this phone (not in the cloud backup). It keeps a customer or helper
 * from opening the books on an unattended phone; it does not encrypt the data.
 */
const SALT = 'billflow-pin-v1';
const unlockedKey = (scope: string) => `billflow:unlocked:${scope}`;

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export async function hashPin(pin: string, scope: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${SALT}:${scope}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function checkPin(pin: string, scope: string, stored: string): Promise<boolean> {
  return (await hashPin(pin, scope)) === stored;
}

/** Unlocked for this browser tab session only. */
export function isUnlocked(scope: string): boolean {
  try {
    return sessionStorage.getItem(unlockedKey(scope)) === '1';
  } catch {
    return false;
  }
}

export function markUnlocked(scope: string, on = true) {
  try {
    if (on) sessionStorage.setItem(unlockedKey(scope), '1');
    else sessionStorage.removeItem(unlockedKey(scope));
  } catch {
    /* ignore */
  }
}
