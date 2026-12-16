// Wrong passwords, by address (hosted-voice PLAN, Task 4): too many in a window lock the address
// out for a while, so the shared password can't be guessed at speed. In memory: a restart clears it.

export class Lockout {
  /** When each address's recent wrong passwords came. */
  private readonly failures = new Map<string, number[]>();
  private readonly lockedUntil = new Map<string, number>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly lockMs: number;

  constructor(options: { maxFailures?: number; windowMs?: number; lockMs?: number } = {}) {
    this.maxFailures = options.maxFailures ?? 5;
    this.windowMs = options.windowMs ?? 600_000;
    this.lockMs = options.lockMs ?? 600_000;
  }

  isLocked(ip: string, nowMs: number): boolean {
    const until = this.lockedUntil.get(ip);
    return until !== undefined && nowMs < until;
  }

  fail(ip: string, nowMs: number): void {
    this.prune(nowMs);
    const times = [...(this.failures.get(ip) ?? []), nowMs];
    if (times.length < this.maxFailures) {
      this.failures.set(ip, times);
      return;
    }
    this.failures.delete(ip);
    this.lockedUntil.set(ip, nowMs + this.lockMs);
  }

  /** How many addresses are remembered. */
  get size(): number {
    return this.failures.size + this.lockedUntil.size;
  }

  /** Drops every failure older than the window and every lock that's over, whoever's they are: most addresses never come back. */
  private prune(nowMs: number): void {
    for (const [ip, times] of this.failures) {
      const recent = times.filter((t) => nowMs - t < this.windowMs);
      if (recent.length === 0) this.failures.delete(ip);
      else this.failures.set(ip, recent);
    }
    for (const [ip, until] of this.lockedUntil) if (nowMs >= until) this.lockedUntil.delete(ip);
  }
}
