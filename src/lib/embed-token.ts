/**
 * Holds the person's token in memory only (never the URL, a cookie or web storage) and lets code
 * that got a 401 wait for the parent's next `musk:token`. Pure, so it runs under `node --test`.
 */

export type HeldToken = { token: string; expiresAt: string };

export class TokenHolder {
  #held: HeldToken | null = null;
  #waiters: ((t: HeldToken | null) => void)[] = [];
  #listeners = new Set<(t: HeldToken) => void>();

  get current(): HeldToken | null {
    return this.#held;
  }

  set(token: string, expiresAt: string): void {
    this.#held = { token, expiresAt };
    const waiters = this.#waiters;
    this.#waiters = [];
    waiters.forEach((w) => w(this.#held));
    this.#listeners.forEach((l) => l(this.#held as HeldToken));
  }

  onChange(listener: (t: HeldToken) => void): () => void {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  }

  /** Forgets the token (it was refused). The next `next()` waits for a different one. */
  drop(): void {
    this.#held = null;
  }

  /** Resolves with the next token the parent sends, or `null` after `timeoutMs`. */
  next(timeoutMs: number, signal?: AbortSignal): Promise<HeldToken | null> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (t: HeldToken | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.#waiters = this.#waiters.filter((w) => w !== finish);
        resolve(t);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      signal?.addEventListener("abort", () => finish(null), { once: true });
      this.#waiters.push(finish);
    });
  }
}
