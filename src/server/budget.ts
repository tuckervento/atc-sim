// The spend budget (hosted-voice PLAN, Task 2). A request reserves its worst-case cost before it's
// sent and settles at its real cost after, so requests in flight together can't each pass a check
// against the same total. Two kinds: SpendMeter (spend.ts), a local run's --max-spend, in memory; and
// DailyBudget here, the hosted server's: every player's spend in a UTC day, kept on disk.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export class SpendCapError extends Error {}

/** A request's worst-case cost, held until it settles. */
export interface Reservation {
  readonly ceilingUsd: number;
}

export interface Budget {
  readonly capUsd: number;
  /** Settled spend (today's, for DailyBudget). */
  readonly spent: number;
  /** Throws SpendCapError if spent + in-flight ceilings + ceilingUsd > capUsd. */
  reserve(ceilingUsd: number, what: string): Reservation;
  /** Replaces the reservation's ceiling with the actual cost. Throws if already settled. */
  settle(r: Reservation, actualUsd: number): void;
  /** A charge with no reservation (the warm-up). May pass the cap. */
  add(usd: number): void;
}

/** Throws for an amount that isn't a number of dollars: NaN compares false with any cap, so it would pass one. */
export function checkUsd(usd: number): void {
  if (!(Number.isFinite(usd) && usd >= 0)) throw new Error(`spend: bad amount ${usd}`);
}

/** What DailyBudget keeps on disk. */
interface Kept {
  /** The UTC date, YYYY-MM-DD. */
  day: string;
  spentUsd: number;
}

/** Throws naming the file: guessing $0 for one that can't be read would let the day's budget be spent twice. */
function parseKept(file: string, text: string): Kept {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const { day, spentUsd } = (raw ?? {}) as Partial<Record<keyof Kept, unknown>>;
  if (typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day) || typeof spentUsd !== 'number' || !Number.isFinite(spentUsd) || spentUsd < 0) {
    throw new Error(`${file} isn't a spend file ({"day":"YYYY-MM-DD","spentUsd":n}). Fix it, or delete it to start today at $0.`);
  }
  return { day, spentUsd };
}

export class DailyBudget implements Budget {
  readonly capUsd: number;
  private readonly file: string;
  private readonly now: () => Date;
  private readonly open = new Set<Reservation>();
  private total = 0;
  private day: string;
  /** Whether the last save worked. */
  private saved = true;
  private readonly log: (line: string) => void;

  constructor(options: { file: string; capUsd: number; now?: () => Date; log?: (line: string) => void }) {
    if (!(Number.isFinite(options.capUsd) && options.capUsd > 0)) throw new Error(`the daily voice budget must be a positive number of dollars, got ${options.capUsd}`);
    this.file = options.file;
    this.capUsd = options.capUsd;
    this.now = options.now ?? (() => new Date());
    this.log = options.log ?? ((line) => console.error(line));
    this.day = this.today();
    mkdirSync(dirname(this.file), { recursive: true });
    if (existsSync(this.file)) {
      const kept = parseKept(this.file, readFileSync(this.file, 'utf8'));
      this.day = kept.day;
      this.total = kept.spentUsd;
    }
  }

  get spent(): number {
    this.startDay();
    return this.total;
  }

  reserve(ceilingUsd: number, what: string): Reservation {
    checkUsd(ceilingUsd);
    this.startDay();
    if (!this.saved) this.save();
    if (!this.saved) throw new Error("the day's voice spend can't be saved, so nothing more is spent until it can");
    let inFlight = 0;
    for (const r of this.open) inFlight += r.ceilingUsd;
    if (this.total + inFlight + ceilingUsd > this.capUsd) {
      throw new SpendCapError(
        `daily voice budget: $${this.total.toFixed(4)} spent + $${inFlight.toFixed(4)} in flight + up to $${ceilingUsd.toFixed(4)} for this ${what} would pass $${this.capUsd} (UTC ${this.day})`,
      );
    }
    const r: Reservation = { ceilingUsd };
    this.open.add(r);
    return r;
  }

  settle(r: Reservation, actualUsd: number): void {
    checkUsd(actualUsd);
    if (!this.open.delete(r)) throw new Error('spend: this reservation is already settled');
    this.add(actualUsd);
  }

  add(usd: number): void {
    checkUsd(usd);
    this.startDay();
    this.total += usd;
    this.save();
  }

  /**
   * Written beside the file and renamed over it, so a crash mid-write leaves the old total, not half
   * a file. If it can't be, nothing throws here, where the money is already spent: `reserve` refuses
   * instead, as a restart would read the older total and could spend the difference again.
   */
  private save(): void {
    const kept: Kept = { day: this.day, spentUsd: this.total };
    try {
      writeFileSync(`${this.file}.tmp`, `${JSON.stringify(kept)}\n`);
      renameSync(`${this.file}.tmp`, this.file);
    } catch (err) {
      if (this.saved) this.log(`voice-server: can't save the day's spend, so no paid request is taken until it can be: ${err instanceof Error ? err.message : String(err)}`);
      this.saved = false;
      return;
    }
    if (!this.saved) this.log("voice-server: the day's spend is saved again");
    this.saved = true;
  }

  /** Past 00:00 UTC: today's total starts at 0. Reservations in flight stay, and settle into the new day. */
  private startDay(): void {
    const today = this.today();
    if (today === this.day) return;
    this.day = today;
    this.total = 0;
  }

  /** The UTC date, YYYY-MM-DD. */
  private today(): string {
    return this.now().toISOString().slice(0, 10);
  }
}
