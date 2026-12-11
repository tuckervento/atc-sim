import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, getAircraft, routeStartOf, step } from '../../sim/sim.ts';
import { parseTerse } from '../../sim/terse.ts';
import { extendTo, sendText, startDraft } from './route-draw.ts';
import { applyHeard, createSession, submit, type Session, type SessionRadio } from './session.ts';

/** A TEST session with DAL4, a T1 departure, at ramp 7's edge (rb7), on ground's frequency. */
function withDal4(): Session {
  const session = createSession(loadAirport(testAirport), { seed: 1 });
  addAircraft(session.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
  return session;
}

function send(session: Session, text: string): void {
  const result = submit(session, text);
  if (!result.ok) throw new Error(`"${text}": ${result.error.message}`);
}

/** The taxi a terse command carries, as parsed: what the game understood. */
function taxiOf(text: string) {
  const parsed = parseTerse(text);
  if (!parsed.ok || parsed.command.type !== 'transmission') throw new Error(`"${text}" isn't a transmission`);
  const taxi = parsed.command.instructions.find((i) => i.type === 'taxi');
  if (!taxi) throw new Error(`"${text}" has no taxi`);
  return taxi;
}

describe('the understood record (3A.6): what the game understood the player to say, per aircraft', () => {
  it('a typed taxi the pilot takes is recorded as said', () => {
    const session = withDal4();
    expect(session.understood.get('DAL4')).toBeUndefined();
    send(session, 'DAL4 taxi 27 via #7 A A9');
    expect(session.understood.get('DAL4')).toEqual({ taxi: taxiOf('DAL4 taxi 27 via #7 A A9'), handoff: null, refused: null });
  });

  it('a handoff stands through a re-route to a runway, and is dropped by a taxi elsewhere, as the sim drops it (3B.3)', () => {
    const session = atC();
    send(session, 'DAL4 taxi 27 via A, monitor tower');
    send(session, 'DAL4 taxi 27 via A');
    expect(session.understood.get('DAL4')?.handoff).toEqual({ mode: 'monitor', facility: 'tower' });
    send(session, 'DAL4 taxi ramp T2 via A');
    expect(session.understood.get('DAL4')?.handoff).toBeNull();
    expect(getAircraft(session.sim, 'DAL4').advisories.handoff).toBeNull();
  });

  it('a correction replaces the parts it gives; the rest stands, and it matches the clearance the pilot flies (no mistakes before 3C)', () => {
    const session = atC();
    send(session, 'DAL4 taxi ramp T2 via A');
    const result = submit(session, 'DAL4 neg to 27');
    expect(result.ok && result.lines.filter((l) => l.kind === 'unable')).toEqual([]);
    const taxi = session.understood.get('DAL4')?.taxi;
    expect(taxi).toEqual({ type: 'taxi', to: { kind: 'runway', name: '27' }, via: [{ taxiway: 'A', turn: null }], holdShort: [] });
    expect(taxi).toEqual(getAircraft(session.sim, 'DAL4').clearance?.taxi);
  });

  it('a taxi the pilot refuses leaves the record as it was; a correction right after corrects the refused one, whose destination stands (P.20)', () => {
    const session = atC();
    send(session, 'DAL4 taxi ramp T2 via A');
    step(session.sim, 50);
    send(session, 'DAL4 taxi 27 via F');
    expect(session.understood.get('DAL4')?.taxi?.to).toEqual({ kind: 'ramp', name: 'T2' });
    send(session, 'DAL4 neg via A');
    const rec = session.understood.get('DAL4');
    expect(rec?.taxi).toEqual({ type: 'taxi', to: { kind: 'runway', name: '27' }, via: [{ taxiway: 'A', turn: null }], holdShort: [] });
    expect(rec?.taxi).toEqual(getAircraft(session.sim, 'DAL4').clearance?.taxi);
    expect(rec?.refused).toBeNull();
  });

  it('a hold-short on its own adds to the taxi it was given with', () => {
    const session = withDal4();
    send(session, 'DAL4 taxi 27 via #7 A A9');
    send(session, 'DAL4 hs C');
    const taxi = session.understood.get('DAL4')?.taxi;
    expect(taxi?.holdShort).toEqual([{ kind: 'taxiway', name: 'C' }]);
    expect(taxi).toEqual(getAircraft(session.sim, 'DAL4').clearance?.taxi);
  });

  it('a handoff is recorded with the taxi; a transmission to an unknown callsign records nothing', () => {
    const session = withDal4();
    send(session, 'DAL4 taxi 27 via #7 A A9, monitor tower');
    expect(session.understood.get('DAL4')).toMatchObject({ taxi: { to: { kind: 'runway', name: '27' } }, handoff: { mode: 'monitor', facility: 'tower' } });
    send(session, 'ZZZ9 monitor tower');
    expect(session.understood.has('ZZZ9')).toBe(false);
  });

  it('a route drawn with the mouse (3A.2) and the same route typed give the same record', () => {
    const drawn = withDal4();
    const draft = extendTo(drawn.sim.index, startDraft('DAL4', routeStartOf(drawn.sim, 'DAL4')), 'a9H');
    if (draft === null) throw new Error("can't draw to a9H");
    const sent = sendText(drawn.sim.index, draft, routeStartOf(drawn.sim, 'DAL4'));
    if (!sent.ok) throw new Error(sent.reason);
    send(drawn, sent.text);
    const typed = withDal4();
    send(typed, 'DAL4 taxi 27 via #7 A A9');
    expect(drawn.understood.get('DAL4')?.taxi).not.toBeNull();
    expect(drawn.understood.get('DAL4')).toEqual(typed.understood.get('DAL4'));
  });

  it('a spoken command (applyHeard, the voice path) is recorded as the typed one is', () => {
    const radio: SessionRadio = { transmission: () => {}, events: () => {}, notUnderstood: () => {}, onAir: () => {} };
    const spoken = createSession(loadAirport(testAirport), { seed: 1, radio });
    addAircraft(spoken.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    const text = 'DAL4 taxi 27 via #7 A A9, monitor tower';
    const parsed = parseTerse(text);
    if (!parsed.ok || parsed.command.type !== 'transmission') throw new Error('not a transmission');
    applyHeard(spoken, 'delta four taxi two seven', { ok: true, command: parsed.command, terse: text }, { answer: () => {}, none: () => {} });
    const typed = withDal4();
    send(typed, text);
    expect(spoken.understood.get('DAL4')?.handoff).not.toBeNull();
    expect(spoken.understood.get('DAL4')).toEqual(typed.understood.get('DAL4'));
  });
});

/** A TEST session with DAL4 at aC, arrived from aTB (sim.test.ts's P.20 cases). */
function atC(): Session {
  const session = createSession(loadAirport(testAirport), { seed: 1 });
  addAircraft(session.sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
  return session;
}
