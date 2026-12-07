/**
 * A short vibration on Android phones for things that really happened (a bill saved, the mic
 * opened, a command not understood). Silent where unsupported or when reduced motion is asked.
 */
export function haptic(pattern: number | number[] = 12) {
  try {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}
