// Wrong passwords, by address (hosted-voice PLAN, Task 4): too many in a window lock the address
// out for a while, so the shared password can't be guessed at speed. In memory: a restart clears it.

import { isIPv6 } from 'node:net';

/**
 * What an address is counted as: IPv4 as it is, IPv6 by its /64. One person usually has a whole /64,
 * so counting its addresses one by one would give them as many guesses as they like.
 */
export function lockKey(ip: string): string {
  if (!isIPv6(ip)) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1] !== undefined) return mapped[1];
  // Written out in full, without a zone ("%en0"). A dotted tail is the last two groups, which don't count here.
  const [head = '', tail] = ip.replace(/%.*$/, '').replace(/\d+\.\d+\.\d+\.\d+$/, '0:0').split('::');
  const groups = (part: string): string[] => (part === '' ? [] : part.split(':'));
  const [before, after] = [groups(head), groups(tail ?? '')];
  const full = [...before, ...Array<string>(8 - before.length - after.length).fill('0'), ...after];
  return `${full.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(':')}::/64`;
}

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
