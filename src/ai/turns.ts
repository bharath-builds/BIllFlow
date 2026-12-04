/**
 * Turn tracking for the conversation loop.
 *
 * Every user turn (spoken or typed) gets a new id and an AbortSignal. Starting
 * a new turn aborts the previous one: its pending model call, its speech and
 * any audio still queued. A result carrying an old id is dropped by
 * `isCurrent`. Dropping a stale *response* never undoes an *action*: actions
 * are committed by the executor synchronously, and only for the current turn.
 */

export interface Turn {
  id: number;
  signal: AbortSignal;
  startedAt: number;
}

export class TurnManager {
  private seq = 0;
  private ctl: AbortController | null = null;
  private current: Turn | null = null;

  /** Begin a new turn, cancelling whatever the previous one was still doing. */
  begin(now = performance.now()): Turn {
    this.ctl?.abort();
    this.ctl = new AbortController();
    this.current = { id: ++this.seq, signal: this.ctl.signal, startedAt: now };
    return this.current;
  }

  /** Cancel the current turn without starting another (the mic button, "ruko"). */
  cancel(): void {
    this.ctl?.abort();
    this.ctl = null;
    this.current = null;
  }

  isCurrent(id: number): boolean {
    return this.current?.id === id && !this.current.signal.aborted;
  }

  get active(): Turn | null {
    return this.current;
  }
}

export const turns = new TurnManager();
