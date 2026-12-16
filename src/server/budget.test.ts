import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DailyBudget, SpendCapError } from './budget.ts';

/** A spend file that doesn't exist yet, in a temp directory of its own. */
const freshFile = () => join(mkdtempSync(join(tmpdir(), 'budget-')), 'spend.json');

describe('DailyBudget', () => {
  it('refuses a reservation that would pass the cap, counting in-flight ones', () => {
    const budget = new DailyBudget({ file: freshFile(), capUsd: 1, now: () => new Date('2026-12-15T12:00:00Z') });
    budget.reserve(0.6, 'interpret');
    expect(() => budget.reserve(0.6, 'speak')).toThrow(SpendCapError);
    expect(() => budget.reserve(0.6, 'speak')).toThrow('daily voice budget: $0.0000 spent + $0.6000 in flight + up to $0.6000 for this speak would pass $1 (UTC 2026-12-15)');
  });

  it('settle replaces the ceiling with the actual cost', () => {
    const budget = new DailyBudget({ file: freshFile(), capUsd: 1 });
    const r = budget.reserve(0.6, 'interpret');
    budget.settle(r, 0.1);
    expect(budget.spent).toBe(0.1);
    expect(() => budget.reserve(0.8, 'interpret')).not.toThrow();
  });

  it('settling a reservation twice throws', () => {
    const budget = new DailyBudget({ file: freshFile(), capUsd: 1 });
    const r = budget.reserve(0.6, 'interpret');
    budget.settle(r, 0.1);
    expect(() => budget.settle(r, 0.1)).toThrow('spend: this reservation is already settled');
    expect(budget.spent).toBe(0.1);
  });

  it('persists the settled total across instances', () => {
    const file = freshFile();
    const now = () => new Date('2026-12-15T12:00:00Z');
    const first = new DailyBudget({ file, capUsd: 1, now });
    first.settle(first.reserve(0.6, 'interpret'), 0.25);
    expect(new DailyBudget({ file, capUsd: 1, now }).spent).toBe(0.25);
    first.add(0.5);
    // A reservation in flight isn't kept: a restart drops its request too.
    first.reserve(0.1, 'speak');
    expect(new DailyBudget({ file, capUsd: 1, now }).spent).toBe(0.75);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ day: '2026-12-15', spentUsd: 0.75 });
  });

  it('starts at zero with no file', () => {
    // A fresh volume: neither the file nor its directory is there.
    const file = join(mkdtempSync(join(tmpdir(), 'budget-')), 'not', 'yet', 'spend.json');
    const budget = new DailyBudget({ file, capUsd: 1 });
    expect(budget.spent).toBe(0);
    budget.add(0.003);
    expect(new DailyBudget({ file, capUsd: 1 }).spent).toBe(0.003);
  });

  it('starts a new day at 00:00 UTC', () => {
    const file = freshFile();
    let at = new Date('2026-12-15T23:59:59Z');
    const budget = new DailyBudget({ file, capUsd: 1, now: () => at });
    budget.add(0.9);
    expect(() => budget.reserve(0.2, 'interpret')).toThrow('(UTC 2026-12-15)');
    at = new Date('2026-12-16T00:00:00Z');
    expect(budget.spent).toBe(0);
    expect(() => budget.reserve(0.2, 'interpret')).not.toThrow();
    // A server started on the new day, with the old day's file still there.
    expect(new DailyBudget({ file, capUsd: 1, now: () => at }).spent).toBe(0);
  });

  it('a reservation from before midnight settles into the new day', () => {
    const file = freshFile();
    let at = new Date('2026-12-15T23:59:59Z');
    const budget = new DailyBudget({ file, capUsd: 1, now: () => at });
    budget.add(0.4);
    const r = budget.reserve(0.6, 'interpret');
    at = new Date('2026-12-16T00:00:01Z');
    budget.settle(r, 0.1);
    expect(budget.spent).toBe(0.1);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ day: '2026-12-16', spentUsd: 0.1 });
  });

  it('throws naming the file when it is malformed', () => {
    const file = freshFile();
    for (const text of ['', '{"day":"2026-12-15"', '[]', 'null', '{"day":"today","spentUsd":1}', '{"day":"2026-12-15","spentUsd":"1"}', '{"day":"2026-12-15","spentUsd":-1}', '{"day":"2026-12-15"}']) {
      writeFileSync(file, text);
      expect(() => new DailyBudget({ file, capUsd: 1 }), text).toThrow(`${file} isn't a spend file`);
    }
  });

  it('refuses a cap, a ceiling or a cost that is not a real amount, which would slip past the cap', () => {
    for (const capUsd of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
      expect(() => new DailyBudget({ file: freshFile(), capUsd })).toThrow(`the daily voice budget must be a positive number of dollars, got ${capUsd}`);
    }
    const budget = new DailyBudget({ file: freshFile(), capUsd: 1 });
    expect(() => budget.reserve(Number.NaN, 'speak')).toThrow('spend: bad amount NaN');
    expect(() => budget.add(-0.1)).toThrow('spend: bad amount -0.1');
    const r = budget.reserve(0.6, 'speak');
    expect(() => budget.settle(r, Number.NaN)).toThrow('spend: bad amount NaN');
    // Still held, so it can settle properly.
    budget.settle(r, 0.1);
    expect(budget.spent).toBe(0.1);
  });

  it("reserves nothing more while the total can't be saved, and works again once it can, with nothing lost", () => {
    const dir = mkdtempSync(join(tmpdir(), 'budget-'));
    const file = join(dir, 'spend.json');
    const logged: string[] = [];
    const options = { file, capUsd: 1, now: () => new Date('2026-12-15T12:00:00Z'), log: (l: string) => logged.push(l) };
    const budget = new DailyBudget(options);
    budget.add(0.1);
    const inFlight = budget.reserve(0.2, 'speak');
    // A directory where the temporary file goes: nothing can be written there.
    mkdirSync(`${file}.tmp`);
    // The request was made, so its cost stands; only keeping it failed.
    budget.settle(inFlight, 0.2);
    expect(budget.spent).toBeCloseTo(0.3, 12);
    for (let i = 0; i < 3; i++) expect(() => budget.reserve(0.1, 'speak')).toThrow("the day's voice spend can't be saved, so nothing more is spent until it can");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatch(/^voice-server: can't save the day's spend, so no paid request is taken until it can be: EISDIR/);
    rmdirSync(`${file}.tmp`);
    budget.settle(budget.reserve(0.1, 'speak'), 0.1);
    expect(logged.slice(1)).toEqual(["voice-server: the day's spend is saved again"]);
    expect(new DailyBudget(options).spent).toBeCloseTo(0.4, 12);
  });
});
