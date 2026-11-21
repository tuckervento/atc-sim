// The soak runner (PLAN 1.14): a KJFK session at the peak, played by the bot and watched by the
// harness, comes back with its report.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { runSession } from './run.ts';
import { PEAK } from './traffic.ts';

const airport = loadAirport(kjfkBase, kjfkOverrides);

describe('the soak runner (1.14)', () => {
  it('plays 5 minutes of KJFK at the peak, seed 1: no failure, traffic moving, the session running', () => {
    const r = runSession({ airport, seed: 1, minutes: 5, rates: PEAK, flows: KJFK_FLOWS });
    expect(r.failure).toBeNull();
    expect(r.session).toEqual({ state: 'running' });
    expect(r.report.counts.seen).toBeGreaterThan(0);
    expect(r.bot.clearances).toBeGreaterThan(0);
  }, 60_000);

  it('stops at the first failure and says what it was: every bound 1 s, an aircraft standing still is stuck within the first minutes', () => {
    const bounds = { checkInToTakeoffS: 1, acceptedToTakeoffS: 1, clearToGateS: 1, clearToGateHoldingS: 1, rampAcceptedToGateS: 1, crossingApprovalS: 1, unmovedS: 1, sameBlockerS: 1 };
    const r = runSession({ airport, seed: 1, minutes: 5, rates: PEAK, flows: KJFK_FLOWS, bounds });
    expect(r.failure).toMatch(/^stuck: /);
    expect(r.minutes).toBeLessThan(5);
  }, 60_000);
});
