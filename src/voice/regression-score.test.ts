import { describe, expect, it } from 'vitest';
import type { Transmission } from '../sim/commands.ts';
import { parseTerse } from '../sim/terse.ts';
import { scoreLine, scoreRefusal, stageStats, tally } from './regression-score.ts';

function cmd(text: string): Transmission {
  const r = parseTerse(text);
  if (!r.ok) throw new Error(`'${text}' doesn't parse: ${r.error.message}`);
  if (r.command.type !== 'transmission') throw new Error(`'${text}' isn't a transmission`);
  return r.command;
}

describe('scoreLine', () => {
  it('scores an exact answer exact, with every field it has correct and the rest not counted', () => {
    // `taxi ... , hs B` is a taxi then a separate hold-short; folded into the taxi, it's the same.
    const s = scoreLine(cmd('DAL4 taxi 31L via A R:KE hs B'), cmd('DAL4 taxi 31L via A R:KE, hs B'));
    expect(s).toEqual({
      valid: true,
      exact: true,
      fields: { callsign: true, types: true, destination: true, route: true, turns: true, holdShorts: true, crossings: null, other: null },
    });
  });

  it('scores a miss field by field: the route right, the turns slid one taxiway early', () => {
    // Phase 0's line 10 miss on Nova-3 (docs/spikes/voice-loop.md § Findings, 2).
    const s = scoreLine(cmd('AAL142 taxi ramp T8 via KD R:B L:H hs A'), cmd('AAL142 taxi ramp T8 via R:KD L:B H hs A'));
    expect(s).toEqual({
      valid: true,
      exact: false,
      fields: { callsign: true, types: true, destination: true, route: true, turns: false, holdShorts: true, crossings: null, other: null },
    });
  });

  it('scores an invalid answer wrong on every field the expected command has', () => {
    expect(scoreLine(cmd('BAW175 monitor tower 119.1'), null)).toEqual({
      valid: false,
      exact: false,
      fields: { callsign: false, types: false, destination: null, route: null, turns: null, holdShorts: null, crossings: null, other: false },
    });
  });

  it('counts an invented value as wrong in a field the expected command lacks', () => {
    const s = scoreLine(cmd('IBE626 hs B'), cmd('IBE626 hs B, hold'));
    expect(s.exact).toBe(false);
    expect(s.fields.types).toBe(false);
    expect(s.fields.holdShorts).toBe(true);
    expect(s.fields.crossings).toBeNull();
  });
});

describe('tally', () => {
  it('adds up exact, valid and each field over the lines it counts for', () => {
    const t = tally([
      scoreLine(cmd('DAL4 taxi 31L via A R:KE hs B'), cmd('DAL4 taxi 31L via A R:KE hs B')),
      scoreLine(cmd('AAL142 taxi ramp T8 via KD R:B L:H hs A'), cmd('AAL142 taxi ramp T8 via R:KD L:B H hs A')),
      scoreLine(cmd('BAW175 monitor tower 119.1'), null),
    ]);
    expect(t.lines).toBe(3);
    expect(t.exact).toBe(1);
    expect(t.valid).toBe(2);
    expect(t.fields.callsign).toEqual({ correct: 2, of: 3 });
    expect(t.fields.turns).toEqual({ correct: 1, of: 2 });
    expect(t.fields.other).toEqual({ correct: 0, of: 1 });
    expect(t.fields.crossings).toEqual({ correct: 0, of: 0 });
  });
});

describe('stageStats', () => {
  it('gives the nearest-rank median and p95, whatever the order, and nulls with no samples', () => {
    // Nearest rank: the ceil(p·n)-th smallest. Median of 5 is the 3rd; p95 of 20 is the 19th.
    expect(stageStats([50, 10, 40, 20, 30])).toEqual({ n: 5, median: 30, p95: 50 });
    const twenty = Array.from({ length: 20 }, (_, i) => 20 - i);
    expect(stageStats(twenty)).toEqual({ n: 20, median: 10, p95: 19 });
    expect(stageStats([])).toEqual({ n: 0, median: null, p95: null });
  });
});

describe('scoreRefusal', () => {
  it('is exact when the answer was not a command, with no field counted', () => {
    const s = scoreRefusal(null);
    expect(s.exact).toBe(true);
    expect(s.valid).toBe(false);
    expect(Object.values(s.fields).every((v) => v === null)).toBe(true);
  });

  it('is a miss when the interpreter gave a command, wrong on each field it has', () => {
    const s = scoreRefusal(cmd('DAL1204 taxi penalty via R:KC'));
    expect(s.exact).toBe(false);
    expect(s.valid).toBe(true);
    expect(s.fields.route).toBe(false);
    expect(s.fields.callsign).toBe(false);
    expect(s.fields.crossings).toBeNull();
  });
});
