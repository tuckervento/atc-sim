import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../airport/load.ts';
import type { AircraftTypeCode } from '../sim/aircraft-types.ts';
import type { AddressedTransmission, Instruction } from '../sim/commands.ts';
import { parseTerse } from '../sim/terse.ts';
import { callsignSpoken } from './callsigns.ts';
import type { SimEvent } from '../sim/sim.ts';
import { eventLine, missingLimitLine, readback, sayAgainLine, stationCallingLine, styleFor, type LineContext, type RadioLine, type Style } from './lines.ts';
import { radioNames } from './names.ts';
import { seededRng } from './rng.ts';

const names = radioNames(loadAirport(kjfkBase, kjfkOverrides));
const TYPES: Readonly<Record<string, AircraftTypeCode>> = { DAL4: 'A320', BAW175: 'B77W', N123AB: 'E175', JBU1123: 'A321', UAE202: 'A388' };

/** A line context on KJFK: callsigns spoken from TYPES, `style` for every flight, or each flight's own. */
function context(seed: number, style?: Style): LineContext {
  return {
    names,
    spokenCallsign: (cs) => {
      const type = TYPES[cs];
      if (!type) throw new Error(`test: no type for ${cs}`);
      return callsignSpoken(cs, type);
    },
    style: (cs) => style ?? styleFor(cs, seed),
    // The game's (web time-of-day.ts), kept out of the voice's tests: 14:00 at tick 0, 10 ticks a second.
    timeOfDay: (tick) => {
      const minute = 14 * 60 + Math.floor(tick / 600);
      return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    },
    rng: seededRng(seed),
  };
}

function command(terse: string): AddressedTransmission {
  const parsed = parseTerse(terse);
  if (!parsed.ok) throw new Error(`test fixture "${terse}": ${parsed.error.message}`);
  if (parsed.command.type !== 'transmission' || parsed.command.callsign === null) throw new Error(`test fixture "${terse}" isn't an addressed transmission`);
  return parsed.command;
}

/** One terse line per instruction type: a new type fails the typecheck until it has one. */
const ONE_OF_EACH: Readonly<Record<Instruction['type'], string>> = {
  taxi: 'DAL4 taxi 31L via A R:KE hs B 31R',
  'hold-short': 'DAL4 hs 4R',
  'hold-position': 'DAL4 hold',
  continue: 'DAL4 continue',
  cross: 'DAL4 cross 31R at KE',
  handoff: 'DAL4 contact ramp 125.05',
  correction: 'DAL4 neg hs B',
  atis: 'DAL4 atis P alt 2992',
  'say-again': 'DAL4 say-again',
  'ground-stop': 'DAL4 ground-stop ATL',
  'release-time': 'DAL4 release 1452',
  'hold-for-release': 'DAL4 hold-for-release',
  'expect-delay': 'DAL4 delay 20',
};

describe('readback', () => {
  it('reads back every kind of instruction, callsign last, from the pilot', () => {
    for (const [type, terse] of Object.entries(ONE_OF_EACH)) {
      for (const style of ['terse', 'chatty'] as const) {
        const line = readback(command(terse), context(1, style), 'Ground, Delta four, taxiing on Kilo Foxtrot.');
        expect(line.speaker, type).toBe('pilot');
        expect(line.callsign, type).toBe('DAL4');
        if (type === 'say-again') expect(line.text).toBe('Ground, Delta four, taxiing on Kilo Foxtrot.');
        else expect(line.text, `${type} (${style}): "${line.text}"`).toMatch(/^[A-Z].*, Delta four\.$/);
      }
    }
  });

  it('reads back an open taxi with its limit as the last hold-short, and no destination (3D.4)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const text = readback(command('DAL4 taxi via A B hs D C'), context(seed), null).text;
      expect(text, text).toMatch(/Alpha.*Bravo.*hold short (of )?Delta(,| and| then).*Charlie/i);
      expect(text, text).not.toMatch(/ramp|runway|pad/i);
    }
  });

  it("says every kind of destination by the airport's own name", () => {
    const said: Array<[string, string]> = [
      ['DAL4 taxi ramp T4 via L:B KE', 'Terminal four ramp'],
      ['DAL4 taxi ramp via B', 'ramp'],
      ['DAL4 taxi pad via L:KD', 'pad'],
      ['DAL4 taxi pad KILO via L:KD', 'Kilo pad'],
      ['DAL4 taxi penalty via KF B', 'penalty box'],
      ['DAL4 taxi penalty QUEBEC via KF B', 'Penalty box'],
      ['DAL4 taxi hardstand via Q Q5', 'hardstand'],
      ['DAL4 taxi hardstand SOUTH via Q Q5', 'South Hardstand'],
      ['DAL4 taxi hangar via S', 'company hangar'],
      ['DAL4 taxi hangar DAL via S', 'Delta hangar'],
      ['DAL4 taxi 31L via A', 'three one left'],
    ];
    for (const [terse, place] of said) {
      for (let seed = 1; seed <= 6; seed++) {
        // A readback capitalizes its first word, which may be the place ("Pad via ...").
        const text = readback(command(terse), context(seed), null).text;
        expect(text.toLowerCase(), `${terse}: "${text}"`).toContain(place.toLowerCase());
      }
    }
  });
});

const TAXI: Instruction = { type: 'taxi', to: { kind: 'runway', name: '31L' }, via: [{ taxiway: 'A', turn: null }], holdShort: [] };

/** One of each event that goes on the air, on KJFK, with the line's speaker and a phrase it must hold. */
const ON_AIR: Array<[SimEvent, RadioLine['speaker'], RegExp]> = [
  [{ tick: 1, type: 'check-in', callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: 'O', release: null }, 'pilot', /^Ground, Delta four, .*Kilo Foxtrot(, ready to taxi)?, (information|with) Oscar\.$/],
  [{ tick: 1, type: 'check-in', callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: null, release: null }, 'pilot', /^Ground, Delta four, .*Kilo Foxtrot(, ready to taxi)?\.$/],
  [{ tick: 1, type: 'clear-of-runway', callsign: 'BAW175', runwayEnd: '31L', exit: 'KE', exitId: 'x' }, 'pilot', /^Ground, Speedbird one seventy-five heavy, .*clear (of )?three one left at Kilo Echo\.$/],
  [{ tick: 1, type: 'clear-of-runway', callsign: 'BAW175', runwayEnd: '31R', exit: null, exitId: 'x' }, 'pilot', /clear (of )?three one right\.$/],
  [{ tick: 1, type: 'arrived', callsign: 'DAL4', destination: { kind: 'runway', runwayEnd: '31L', departureLine: 'x', holdShort: 'h45352539' } }, 'pilot', /^Ground, Delta four, holding short (of )?three one left at Kilo\.$/],
  [{ tick: 1, type: 'arrived', callsign: 'DAL4', destination: { kind: 'ramp', terminal: 'T4', rampHandoff: 'rhKG' } }, 'pilot', /^Ground, Delta four, at .*Kilo Golf.*Terminal four ramp|Terminal four ramp, Kilo Golf/],
  // At an open taxi's limit (3D.4): a taxiway, and a runway's hold line.
  [{ tick: 1, type: 'arrived', callsign: 'DAL4', destination: { kind: 'limit', target: { kind: 'taxiway', name: 'B' }, stop: { index: 3, aheadM: 10, holdShort: null } } }, 'pilot', /^Ground, Delta four, holding short of Bravo\.$/],
  [{ tick: 1, type: 'arrived', callsign: 'DAL4', destination: { kind: 'limit', target: { kind: 'runway', name: '31L' }, stop: { index: 3, aheadM: 0, holdShort: 'h45352539' } } }, 'pilot', /^Ground, Delta four, holding short (of )?three one left at Kilo\.$/],
  [{ tick: 1, type: 'still-holding-short', callsign: 'DAL4', runwayEnd: '31L', holdShort: 'h45352539' }, 'pilot', /^Ground, Delta four, (we're )?still holding short (of )?three one left at Kilo(, ready to go)?\.$/],
  [{ tick: 1, type: 'holding-short', callsign: 'DAL4', node: 'n', holdShort: null, runways: [], target: { kind: 'taxiway', name: 'B' } }, 'pilot', /^Ground, Delta four, holding short of Bravo\.$/],
  [{ tick: 1, type: 'holding-short', callsign: 'DAL4', node: 'n', holdShort: 'h45355718', runways: ['4L/22R'], target: null }, 'pilot', /^Ground, Delta four, holding short of four left at Foxtrot\.$/],
  [{ tick: 1, type: 'unable', callsign: 'DAL4', instruction: TAXI, reason: "taxiways A and B don't connect" }, 'pilot', /^Unable.*route.*, Delta four\.$|^We can't make that route work, verify the route, Delta four\.$/],
  [{ tick: 1, type: 'unable', callsign: 'DAL4', instruction: { type: 'cross', runways: ['31R'], at: null }, reason: 'no 31R ahead' }, 'pilot', /^Unable (the crossing|to cross), Delta four\.$/],
  [{ tick: 1, type: 'ambiguous', callsign: 'DAL4', instruction: TAXI, node: 'n', at: 'B/MB/P', taxiway: 'B', edges: [] }, 'pilot', /(left or right|which way) on Bravo, Delta four\?$/i],
];

describe('eventLine', () => {
  it('gives each event that goes on the air its line, from the pilot', () => {
    for (const [event, speaker, said] of ON_AIR) {
      for (let seed = 1; seed <= 8; seed++) {
        const line = eventLine(event, context(seed));
        expect(line?.speaker, event.type).toBe(speaker);
        expect(line?.callsign, event.type).toBe(event.callsign);
        expect(line?.text, `${event.type}: "${line?.text}"`).toMatch(said);
      }
    }
  });

  it('a check-in with a release time says it last, in the time of day (3B.1): "fourteen fifty-two" or "one four five two"; without one, no release', () => {
    const base = { tick: 1, type: 'check-in', callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: 'O' } as const;
    const time = '(fourteen fifty-two|one four five two)';
    const said = new RegExp(`^Ground, Delta four, .*Kilo Foxtrot(, ready to taxi)?, (information|with) Oscar, (release ${time}|${time} release|we've got a ${time} release|we have a release time of ${time})\\.$`);
    const texts = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      for (const style of ['terse', 'chatty'] as const) {
        const text = eventLine({ ...base, release: { tick: 52 * 60 * 10 } }, context(seed, style))?.text ?? '';
        expect(text).toMatch(said);
        texts.add(text);
        expect(eventLine({ ...base, release: null }, context(seed, style))?.text).not.toMatch(/release/);
      }
    }
    expect(texts.size).toBeGreaterThan(2);
  });

  it('says "still holding short" in seeded wordings: the same for a seed, several across seeds', () => {
    const still: SimEvent = { tick: 1, type: 'still-holding-short', callsign: 'DAL4', runwayEnd: '31L', holdShort: 'h45352539' };
    const said = (seed: number, style: Style) => eventLine(still, context(seed, style))?.text;
    expect(said(7, 'chatty')).toBe(said(7, 'chatty'));
    expect(new Set(Array.from({ length: 20 }, (_, i) => said(i + 1, 'terse'))).size).toBe(2);
    expect(new Set(Array.from({ length: 20 }, (_, i) => said(i + 1, 'chatty'))).size).toBeGreaterThan(2);
  });

  it("answers a callsign it doesn't know with \"station calling Ground\"", () => {
    expect(eventLine({ tick: 1, type: 'unknown-callsign', callsign: 'XYZ1' }, context(1))).toEqual({ speaker: 'pilot', callsign: null, text: 'Station calling Ground, say again.' });
  });

  it("says nothing for an event that isn't ground's to hear, or that the map and the log show", () => {
    const silent: SimEvent[] = [
      { tick: 1, type: 'not-on-frequency', callsign: 'DAL4', controller: 'tower' },
      // A missed release window (3B.2): the log says it; the player tells the pilot (C12).
      { tick: 1, type: 'release-missed', callsign: 'DAL4', releaseTick: 600, newReleaseTick: 7200, yours: true },
      // Ramp metering (3B.4): the log says it.
      { tick: 1, type: 'metering', callsign: null, on: true, cause: 'traffic' },
      // The traffic manager (3B.5): the status bar, the strips and the log.
      { tick: 1, type: 'ground-stop-issued', callsign: null, destination: 'ATL', untilTick: 6000, affected: ['DAL4'] },
      { tick: 1, type: 'ground-stop-lifted', callsign: null, destination: 'ATL' },
      { tick: 1, type: 'release-changed', callsign: 'DAL4', releaseTick: null, newReleaseTick: 6000 },
      { tick: 1, type: 'say-again-callsign', callsign: null },
      { tick: 1, type: 'took-off', callsign: 'DAL4', runwayEnd: '31L' },
      { tick: 1, type: 'arrived', callsign: 'DAL4', destination: { kind: 'pad', holdingArea: 'kilo', spot: 'n' } },
      { tick: 1, type: 'ramp-waiting', callsign: 'DAL4', rampHandoff: 'rhKG', terminal: 'T4' },
      { tick: 1, type: 'ramp-entrance-closed', callsign: 'DAL4', rampHandoff: 'rhKG', entrance: 'KG', terminal: 'T4', others: [] },
      // Tower's crossing answers are log text only (P.12).
      { tick: 1, type: 'crossing-approved', callsign: 'DAL4', runways: ['4L/22R'], designators: ['4L'], taxiway: 'J', holdShort: 'h', group: ['DAL4'] },
      { tick: 1, type: 'crossing-held', callsign: 'DAL4', runways: ['4L/22R'], designators: ['4L'], reason: 'traffic on final', group: ['DAL4'] },
      { tick: 1, type: 'crossing-unable', callsign: 'DAL4', reason: 'no runway crossing ahead on its route', group: ['DAL4'] },
      { tick: 1, type: 'crossing-cancelled', callsign: 'DAL4', runways: ['4L/22R'], designators: ['4L'], reason: 'landing traffic' },
    ];
    for (const event of silent) expect(eventLine(event, context(1)), event.type).toBeNull();
  });
});

/** Every readback fixture, plus corrections and multi-part transmissions. */
const READBACKS = [
  ...Object.values(ONE_OF_EACH),
  'DAL4 taxi ramp T4 via L:B KE',
  'DAL4 taxi pad KILO via L:KD',
  'DAL4 taxi penalty QUEBEC via KF B',
  'DAL4 taxi hardstand SOUTH via Q Q5',
  'DAL4 taxi hangar DAL via S',
  'DAL4 neg turn R:KE',
  'DAL4 neg via A B',
  'DAL4 cross 31R at KE, hs B',
  'DAL4 hs B, hs 31R',
  'DAL4 monitor tower',
  'DAL4 release 0905',
  'DAL4 delay 120',
];
const CALLSIGNS = Object.keys(TYPES);

describe('every line', () => {
  it('is words only: no digit, for any callsign, style or seed', () => {
    for (const cs of CALLSIGNS) {
      for (const style of ['terse', 'chatty'] as const) {
        for (let seed = 1; seed <= 20; seed++) {
          const ctx = context(seed, style);
          for (const terse of READBACKS) {
            const text = readback(command(terse.replace(/^DAL4/, cs)), ctx, null).text;
            expect(text, `${cs} "${terse}": "${text}"`).not.toMatch(/\d/);
          }
          for (const [event] of ON_AIR) {
            const text = eventLine({ ...event, callsign: cs } as SimEvent, ctx)?.text ?? '';
            expect(text, `${cs} ${event.type}: "${text}"`).not.toMatch(/\d/);
          }
          expect(sayAgainLine(cs, ctx).text).not.toMatch(/\d/);
        }
      }
    }
  });

  it('comes out the same for the same seed, and varies across seeds', () => {
    const run = (seed: number) => READBACKS.map((t) => readback(command(t), context(seed), null).text);
    expect(run(7)).toEqual(run(7));
    const taxi = new Set(Array.from({ length: 20 }, (_, i) => readback(command(ONE_OF_EACH.taxi), context(i + 1, 'chatty'), null).text));
    expect(taxi.size).toBeGreaterThan(2);
  });

  it('answers a say-again with the last call, after any other readback, or "go ahead" when there is none', () => {
    const ctx = context(1, 'terse');
    const last = 'Ground, Delta four, taxiing on Kilo Foxtrot.';
    expect(readback(command('DAL4 say-again'), ctx, null).text).toBe('Ground, Delta four, go ahead.');
    expect(readback(command('DAL4 hold, say-again'), ctx, last).text).toMatch(/^Hold(ing)?( position)?, Delta four\. Ground, Delta four, taxiing on Kilo Foxtrot\.$/);
    expect(sayAgainLine('BAW175', context(1)).text).toMatch(/^(Sorry, )?[Ss]ay again,? (for )?Speedbird one seventy-five heavy\.$/);
    expect(stationCallingLine()).toEqual({ speaker: 'pilot', callsign: null, text: 'Station calling Ground, say again.' });
  });

  it('asks for the destination or hold-short a taxi left out, in several wordings, and never as "say again" (review-fixes 2.1)', () => {
    const heard = new Set<string>();
    for (const cs of Object.keys(TYPES)) {
      for (let seed = 1; seed <= 20; seed++) {
        const ctx = context(seed);
        const line = missingLimitLine(cs, ctx);
        expect(line).toMatchObject({ speaker: 'pilot', callsign: cs });
        expect(line.text).toMatch(/^[A-Z].*\broute\b/);
        expect(line.text).toMatch(/a destination or a hold short/);
        expect(line.text.endsWith(`, ${ctx.spokenCallsign(cs)}.`), line.text).toBe(true);
        expect(line.text).not.toMatch(/say again|\d/i);
        if (cs === 'DAL4') heard.add(line.text);
      }
    }
    expect(heard.size).toBe(3);
  });
});
