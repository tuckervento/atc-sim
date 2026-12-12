// The voice regression set's data (Phase 2 PLAN, 2.9): Phase 0's 34 test-set lines, each with
// what Q said, its expected command and the game situation it was said in. Copied in, not
// imported: from spikes/voice-loop/test-set/script.md (`say`, `expected`) and
// spikes/voice-loop/interp/context.ts (`FLIGHTS`, `LINE_STATES`), read 2026-11-22. Pure data, so
// it type-checks in every project and a test can read it.
//
// The situation is in 2.3's live-context terms (src/voice/context.ts): who is on frequency, each
// flight's type, role, place, status, taxi clearance and last pilot line. situation.ts spawns the
// flights in a KJFK sim at their places and lays the rest over the sim's views. Every flight is on
// frequency on every line, as in Phase 0; a line's `states` change only the flights it names.
//
// Changed from Phase 0 (Q accepted, 2026-11-22):
// - Aircraft types are the game's, chosen so the context's callsign says "heavy" exactly where Q
//   said it on the recordings (the game takes heavy and super from the type, 2.2): B772 and B748
//   to B77W, E190 to E175, B753 to B739 (types the game doesn't have); and, because Q didn't say
//   heavy for them, AAL100 B77W to B738, EIN104 A333 to A321 and VIR3 A35K to A321; UAE202 A388
//   to B77W, since Q said "heavy" where the game would say "super". `phase0Type` keeps Phase 0's.
//   DAL40 stays a B763, heavy in the game's table, so it's now "Delta forty heavy" where Phase 0
//   said "Delta forty" (Q never says its callsign); its last line says heavy to match.
// - The runway configuration line is KJFK's default ("Land 31L and 31R, depart 31L and 31R"),
//   where Phase 0's said arrivals land 31R and departures use 31L.
// - Taxi clearances are commands in terse form. Phase 0's "taxi to runway 31L" with no route
//   (the departure line) is `taxi 31L via K`. On the wrong-readback lines (26-29) the clearance
//   is the readback, as the prompt says ("the aircraft's current clearance is its readback").
// - Departures at a "ramp edge" stand at one of their terminal's ramp entrances; arrivals that
//   "just exited 31R onto KD" are stopped on KD.
//
// - Lines 21 and 22 are scored as refusals (Q, 3D.3): their scripts route over Kilo Charlie and
//   Kilo Kilo, which KJFK doesn't have, so the reader (P.9) refuses them and no command can match.
//   The right answer for a nonexistent taxiway is "not understood" (say again), `refusal` below.
//
// Phase 0 context with no place in 2.3's format, so dropped on every line: the ATIS line
// ("information Papa, altimeter 2992"), each departure's destination, and the notes on flights
// that aren't the line's addressee (tower's approvals for QTR701 and SWR17, AFR23's release
// time, UAL1416's hold for release, the Delta 767 on B near IBE626). What each line loses for its
// own addressee is in its `dropped`.

import type { AircraftStatus, Role } from '../../src/sim/sim.ts';

/** A ramp entrance (`rampHandoffs` id), or the nth edge named `taxiway` (default the first). */
export type Place = { entrance: string } | { taxiway: string; nth?: number };

export interface FlightState {
  place: Place;
  status: AircraftStatus;
  /** A taxi clearance in terse form without the callsign, e.g. `taxi 31L via A KE`, or null. */
  clearance: string | null;
  /** The pilot's last radio line, or null. */
  lastLine: string | null;
}

export interface Flight {
  callsign: string;
  /** In src/sim/aircraft-types.ts. */
  type: string;
  /** Phase 0's type, when it was swapped for one the game has. */
  phase0Type?: string;
  role: Role;
  terminal: string;
  base: FlightState;
}

export interface Line {
  num: string;
  /** What Q said (script.md `say`): the reference transcript. */
  say: string;
  /** script.md `expected`, in terse form; null for the unscored line and for a `refusal` line. */
  expected: string | null;
  /**
   * The line is scored as a refusal: its script names a taxiway KJFK doesn't have (script.md
   * marks KC and KK [?]), which the reader refuses (P.9), so the right outcome is a "not
   * understood", never a command. `scriptExpected` is script.md's `expected`, kept so a test
   * pins the fixture to the script; `nonexistent` is the taxiway the test checks KJFK lacks.
   */
  refusal?: { scriptExpected: string; nonexistent: string };
  /** The addressee's state on this line, where it differs from its base. */
  states: Readonly<Record<string, Partial<FlightState>>>;
  /** Phase 0 context for this line that 2.3's format has no place for. */
  dropped: readonly string[];
}

const st = (place: Place, status: AircraftStatus, clearance: string | null, lastLine: string | null): FlightState => ({ place, status, clearance, lastLine });

/** Phase 0's 22 flights, by callsign. */
export const FLIGHTS: readonly Flight[] = [
  { callsign: 'AAL100', type: 'B738', phase0Type: 'B77W', role: 'departure', terminal: 'T8', base: st({ entrance: 'rhTA' }, 'idle', null, 'Ground, American one hundred, Terminal Eight, ready to taxi with Papa.') },
  { callsign: 'AAL142', type: 'B77W', role: 'arrival', terminal: 'T8', base: st({ taxiway: 'KD' }, 'idle', null, 'Ground, American one forty-two heavy, clear of three one right at Kilo Delta.') },
  { callsign: 'AFR23', type: 'B77W', role: 'departure', terminal: 'T4', base: st({ taxiway: 'K', nth: 1 }, 'stopped-for-traffic', 'taxi 31L via K', null) },
  { callsign: 'ASA93', type: 'B739', role: 'departure', terminal: 'T7', base: st({ taxiway: 'Y' }, 'taxiing', 'taxi 31L via B Y', 'Three one left, Bravo, Yankee, Alaska niner three.') },
  { callsign: 'BAW175', type: 'B77W', phase0Type: 'B772', role: 'departure', terminal: 'T8', base: st({ taxiway: 'K', nth: 2 }, 'taxiing', 'taxi 31L via A KE K', 'Three one left, Alpha, Kilo Echo, Kilo, Speedbird one seven five heavy.') },
  { callsign: 'DAL1204', type: 'A321', role: 'departure', terminal: 'T4', base: st({ taxiway: 'K', nth: 3 }, 'stopped-for-traffic', 'taxi 31L via K', null) },
  { callsign: 'DAL2340', type: 'B739', role: 'departure', terminal: 'T4', base: st({ entrance: 'rhG' }, 'idle', null, 'Ground, Delta twenty-three forty, taxiing out of the Terminal Four ramp, with Oscar.') },
  { callsign: 'DAL4', type: 'A321', role: 'departure', terminal: 'T4', base: st({ entrance: 'rhHB' }, 'idle', null, 'Ground, Delta four, taxiing out of the Terminal Four ramp, information Papa.') },
  { callsign: 'DAL40', type: 'B763', role: 'arrival', terminal: 'T4', base: st({ taxiway: 'B' }, 'taxiing', 'taxi ramp T4 via KF B', 'Kilo Foxtrot, Bravo, Delta forty heavy.') },
  { callsign: 'DLH405', type: 'B77W', phase0Type: 'B748', role: 'departure', terminal: 'T1', base: st({ entrance: 'rhNA' }, 'idle', null, 'Ground, Lufthansa four zero five heavy, ready to taxi, information Papa.') },
  { callsign: 'EIN104', type: 'A321', phase0Type: 'A333', role: 'departure', terminal: 'T5', base: st({ entrance: 'rhD' }, 'idle', null, 'Ground, Shamrock one zero four, Terminal Five, information Papa.') },
  { callsign: 'IBE626', type: 'A359', role: 'departure', terminal: 'T8', base: st({ taxiway: 'A', nth: 1 }, 'taxiing', 'taxi 31L via A KD', 'Three one left, Alpha, Kilo Delta, Iberia six two six heavy.') },
  { callsign: 'JBU1123', type: 'A320', role: 'departure', terminal: 'T5', base: st({ entrance: 'rhDA' }, 'idle', null, 'Ground, JetBlue eleven twenty-three, out of the Terminal Five ramp, information Papa.') },
  { callsign: 'JBU387', type: 'E175', phase0Type: 'E190', role: 'arrival', terminal: 'T5', base: st({ taxiway: 'KF', nth: 1 }, 'idle', null, 'Ground, JetBlue three eighty-seven, clear three one right at Kilo Foxtrot.') },
  { callsign: 'JBU615', type: 'A321', role: 'departure', terminal: 'T5', base: st({ entrance: 'rhF' }, 'idle', null, 'Ground, JetBlue six one five, Terminal Five, ready to taxi, information Oscar.') },
  { callsign: 'KLM644', type: 'B789', role: 'departure', terminal: 'T4', base: st({ entrance: 'rhKF' }, 'idle', null, 'Ground, KLM six four four heavy, Terminal Four, ready to taxi with Papa.') },
  { callsign: 'QTR701', type: 'B77W', role: 'departure', terminal: 'T8', base: st({ taxiway: 'KE', nth: 1 }, 'holding-short', 'taxi 31L via A KE hs 31R', 'Holding short three one right at Kilo Echo, Qatari seven zero one heavy.') },
  { callsign: 'RPA3560', type: 'E175', role: 'departure', terminal: 'T4', base: st({ taxiway: 'A', nth: 2 }, 'taxiing', 'taxi 31L via A KE', 'Three one left, Alpha, Kilo Echo, Brickyard thirty-five sixty.') },
  { callsign: 'SWR17', type: 'A333', role: 'arrival', terminal: 'T1', base: st({ taxiway: 'Y', nth: 2 }, 'holding-short', 'taxi ramp T1 via Y B hs 22R', 'Holding short two two right at Yankee, Swiss one seven heavy.') },
  { callsign: 'UAE202', type: 'B77W', phase0Type: 'A388', role: 'arrival', terminal: 'T4', base: st({ taxiway: 'KE', nth: 2 }, 'idle', null, 'Ground, Emirates two zero two heavy, clear of three one right at Kilo Echo.') },
  { callsign: 'UAL1416', type: 'B739', phase0Type: 'B753', role: 'departure', terminal: 'T7', base: st({ entrance: 'rhVV' }, 'idle', null, 'Ground, United fourteen sixteen, ready to taxi.') },
  { callsign: 'VIR3', type: 'A321', phase0Type: 'A35K', role: 'arrival', terminal: 'T4', base: st({ taxiway: 'KF', nth: 2 }, 'idle', null, "Ground, Virgin three, clear of three one right at Kilo Foxtrot, our gate's still occupied.") },
];

const NONE: readonly string[] = [];

/** The 34 lines, in script order. */
export const LINES: readonly Line[] = [
  { num: '01', say: 'Delta four, runway three one left, taxi via Alpha, right on Kilo Echo, hold short of Bravo.', expected: 'DAL4 taxi 31L via A R:KE hs B', states: {}, dropped: NONE },
  { num: '02', say: 'JetBlue eleven twenty-three, three one left, taxi via Alpha, Kilo Delta, hold short of Bravo and hold short of runway three one right.', expected: 'JBU1123 taxi 31L via A KD hs B 31R', states: {}, dropped: NONE },
  { num: '03', say: 'American one hundred, okay, three one left, go ahead and take Alpha to Kilo Foxtrot, hold short three one right.', expected: 'AAL100 taxi 31L via A KF hs 31R', states: {}, dropped: NONE },
  { num: '04', say: 'Shamrock one zero four, three one left, Alpha, Juliet, hold short Bravo.', expected: 'EIN104 taxi 31L via A J hs B', states: {}, dropped: NONE },
  { num: '05', say: 'Lufthansa four zero five heavy, left on Alpha, right on Kilo Echo, three one left, hold short three one right, then hold short Kilo.', expected: 'DLH405 taxi 31L via L:A R:KE hs 31R K', states: {}, dropped: NONE },
  { num: '06', say: 'Delta twenty-three forty, information Papa is current, altimeter two niner niner two, runway three one left, Alpha, Kilo Delta, hold short Bravo.', expected: 'DAL2340 atis P alt 2992, taxi 31L via A KD hs B', states: {}, dropped: ['the current ATIS, Papa 2992 (the pilot reported Oscar)'] },
  { num: '07', say: "JetBlue six one five, Kennedy Ground, Oscar's old, information Papa is current, altimeter two niner niner two.", expected: 'JBU615 atis P alt 2992', states: {}, dropped: ['the current ATIS, Papa 2992 (the pilot reported Oscar)'] },
  { num: '08', say: 'Emirates two zero two heavy, taxi to the Terminal Four ramp via Kilo Echo, left on Alpha.', expected: 'UAE202 taxi ramp T4 via KE L:A', states: {}, dropped: NONE },
  { num: '09', say: 'JetBlue three eighty-seven, alright, Kilo Foxtrot, right on Alpha into the ramp, and monitor ramp when you get there.', expected: 'JBU387 taxi ramp via KF R:A, monitor ramp', states: {}, dropped: NONE },
  { num: '10', say: 'American one forty-two heavy, gonna be Kilo Delta, right on Bravo, left Hotel to Terminal Eight, hold short Alpha.', expected: 'AAL142 taxi ramp T8 via KD R:B L:H hs A', states: {}, dropped: NONE },
  { num: '11', say: 'Alaska niner three, hold short of runway four right.', expected: 'ASA93 hs 4R', states: {}, dropped: ['ASA93 is "toward runway 4R (inactive; crossing it needs a clearance)": the sim says only "taxiing on Y"'] },
  {
    num: '12',
    say: 'Delta four, actually, I need you to hold short of three one right, traffic on short final.',
    expected: 'DAL4 hs 31R',
    states: { DAL4: { place: { taxiway: 'KE', nth: 3 }, status: 'taxiing', clearance: 'taxi 31L via A R:KE', lastLine: 'Continuing, Delta four.' } },
    dropped: ['"past B, approaching runway 31R" (the sim says "taxiing on KE")', 'the arrival on short final for 31R', "its hold-short of B was released"],
  },
  { num: '13', say: "Iberia six two six heavy, hold short of Bravo, you'll have a Delta seven sixty-seven passing left to right.", expected: 'IBE626 hs B', states: {}, dropped: ['"approaching B"', 'the Delta 767 (DAL40) taxiing along B'] },
  {
    num: '14',
    say: 'JetBlue eleven twenty-three, hold position.',
    expected: 'JBU1123 hold',
    states: { JBU1123: { place: { taxiway: 'A', nth: 3 }, status: 'taxiing', clearance: 'taxi 31L via A KD hs B 31R', lastLine: 'Three one left, Alpha, Kilo Delta, hold short Bravo and three one right, JetBlue eleven twenty-three.' } },
    dropped: NONE,
  },
  {
    num: '15',
    say: "Iberia six two six heavy, traffic's by, go ahead and continue, thanks for waiting.",
    expected: 'IBE626 continue',
    states: { IBE626: { status: 'holding-short', clearance: 'taxi 31L via A KD hs B', lastLine: 'Hold short Bravo, Iberia six two six heavy.' } },
    dropped: ['the Delta 767 on B has passed'],
  },
  { num: '16', say: 'Speedbird one seven five heavy, stop, stop, hold your position.', expected: 'BAW175 hold', states: {}, dropped: ['the aircraft ahead of it on K has stopped suddenly'] },
  {
    num: '17',
    say: 'Delta four, cross runway three one right at Kilo Echo.',
    expected: 'DAL4 cross 31R at KE',
    states: { DAL4: { place: { taxiway: 'KE', nth: 3 }, status: 'holding-short', clearance: 'taxi 31L via A R:KE hs 31R', lastLine: 'Holding short three one right, Delta four.' } },
    dropped: ['tower approved: cross 31R at KE'],
  },
  { num: '18', say: 'Swiss one seven heavy, go ahead and cross two two right at Yankee, then hold short of Bravo.', expected: 'SWR17 cross 22R at Y, hs B', states: {}, dropped: ['tower approved: cross 22R at Y'] },
  { num: '19', say: 'Qatari seven zero one heavy, at Kilo Echo, cross three one right, then Kilo to three one left.', expected: 'QTR701 cross 31R at KE, taxi 31L via K', states: {}, dropped: ['tower approved: cross 31R at KE'] },
  { num: '20', say: 'Air France two three heavy, exit the line at the next left, Kilo Delta, and hold on the pad.', expected: 'AFR23 taxi pad via L:KD', states: {}, dropped: ['"in the runway 31L departure line" (the sim says "stopped for traffic on K")', 'its release time is still 20 minutes away'] },
  { num: '21', say: 'Delta twelve oh four, bad news, ground stop for Atlanta, take the next right at Kilo Charlie and head over to the penalty box.', expected: null, refusal: { scriptExpected: 'DAL1204 ground-stop ATL, taxi penalty via R:KC', nonexistent: 'KC' }, states: {}, dropped: ['"in the runway 31L departure line"', 'its destination, ATL', 'traffic management has just issued a ground stop for ATL'] },
  {
    num: '22',
    say: 'JetBlue six one five, release time one four five two for you, taxi to the pad via Alpha, Kilo Kilo, and sit tight.',
    expected: null,
    refusal: { scriptExpected: 'JBU615 release 1452, taxi pad via A KK', nonexistent: 'KK' },
    states: { JBU615: { lastLine: 'Copy Papa, two niner niner two, JetBlue six one five.' } },
    dropped: ['traffic management has assigned release time 14:52'],
  },
  { num: '23', say: 'Virgin three, roger, taxi to the penalty box via Kilo Foxtrot, Bravo, and let me know when your gate opens up.', expected: 'VIR3 taxi penalty via KF B', states: {}, dropped: NONE },
  {
    num: '24',
    say: 'Speedbird one seven five heavy, number two for departure, monitor tower one one niner point one.',
    expected: 'BAW175 monitor tower 119.1',
    states: { BAW175: { status: 'holding-short', lastLine: null } },
    dropped: ['"at the runway 31L hold-short line, second in line" (the sim says "holding short on K")'],
  },
  {
    num: '25',
    say: 'Emirates two zero two heavy, contact ramp, so long.',
    expected: 'UAE202 contact ramp',
    states: { UAE202: { place: { entrance: 'rhKG' }, status: 'arrived', clearance: 'taxi ramp T4 via KE L:A', lastLine: 'Terminal Four ramp via Kilo Echo, left Alpha, Emirates two zero two heavy.' } },
    dropped: ['"at the Terminal 4 ramp entrance" (the sim says "arrived at its clearance limit")'],
  },
  {
    num: '26',
    say: 'Delta four, negative, hold short of Bravo, hold short Bravo.',
    expected: 'DAL4 neg hs B',
    states: { DAL4: { clearance: 'taxi 31L via A R:KE', lastLine: 'Three one left, Alpha, right Kilo Echo, Delta four.' } },
    dropped: ['what was issued (with hold short of B), and that the pilot read it back wrong'],
  },
  {
    num: '27',
    say: "Lufthansa four zero five heavy, negative, that's a right turn on Kilo Echo, right on Kilo Echo.",
    expected: 'DLH405 neg turn R:KE',
    states: { DLH405: { clearance: 'taxi 31L via L:A L:KE hs 31R K', lastLine: 'Left Alpha, left Kilo Echo, three one left, hold short three one right, then Kilo, Lufthansa four zero five heavy.' } },
    dropped: ['what was issued (right on KE), and that the pilot read it back wrong'],
  },
  {
    num: '28',
    say: 'American one hundred, nope, departure runway is three one left, not right.',
    expected: 'AAL100 neg to 31L',
    states: { AAL100: { clearance: 'taxi 31R via A KF hs 31R', lastLine: 'Three one right, Alpha, Kilo Foxtrot, hold short three one right, American one hundred.' } },
    dropped: ['what was issued (runway 31L), and that the pilot read it back wrong'],
  },
  {
    num: '29',
    say: "Shamrock one zero four, negative, you've got them backwards, it's Alpha, Juliet, hold short Bravo.",
    expected: 'EIN104 neg via A J hs B',
    states: { EIN104: { clearance: 'taxi 31L via B J hs A', lastLine: 'Three one left, Bravo, Juliet, hold short Alpha, Shamrock one zero four.' } },
    dropped: ['what was issued (via A, J, hold short of B), and that the pilot read it back wrong'],
  },
  {
    num: '30',
    say: 'KLM six four four heavy, sorry, you got stepped on, go ahead and say it again.',
    expected: 'KLM644 say-again',
    states: { KLM644: { lastLine: 'KLM six four four heavy ...' } },
    dropped: ['"[the rest was blocked: two aircraft transmitted at once]"'],
  },
  { num: '31', say: 'Aircraft calling Kennedy Ground, say again your callsign.', expected: '? say-again', states: {}, dropped: ['the unattributed call just received: "Ground, [callsign unreadable], clear of three one right at Kilo Foxtrot."'] },
  { num: '32', say: 'Brickyard thirty-five sixty, ground stop for Boston, expect twenty thirty minutes.', expected: 'RPA3560 ground-stop BOS, delay 20', states: {}, dropped: ['its destination, BOS', 'traffic management has just issued a ground stop for BOS'] },
  { num: '33', say: 'United fourteen sixteen, hold for release, expect one five minutes departure delay.', expected: 'UAL1416 hold-for-release, delay 15', states: {}, dropped: ['traffic management has it on hold for release'] },
  {
    num: '34',
    say: 'JetBlue eleven twenty-three, give way to the Emirates heavy coming off Kilo Echo, then follow him on Alpha.',
    expected: null,
    states: {
      JBU1123: { place: { taxiway: 'A', nth: 3 }, status: 'taxiing', clearance: 'taxi 31L via A KD hs B 31R', lastLine: 'Three one left, Alpha, Kilo Delta, hold short Bravo and three one right, JetBlue eleven twenty-three.' },
      UAE202: { status: 'taxiing', clearance: 'taxi ramp T4 via KE L:A', lastLine: 'Terminal Four ramp via Kilo Echo, left Alpha, Emirates two zero two heavy.' },
    },
    dropped: ['UAE202 is "turning from KE onto A"'],
  },
];
