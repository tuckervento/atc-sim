import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { TICK_S } from '../../sim/sim.ts';
import { frameWork, type FrameState } from './frame.ts';
import { click, emptySelection, type Selection } from './selection.ts';
import { advance, createSession, endByPlayer, submit, type Session } from './session.ts';

const TEST = loadAirport(testAirport);
const NOTHING = { aircraft: false, overlays: false };
const stateOf = (session: Session, selection: Selection = emptySelection): FrameState => ({ changes: session.changes, alpha: session.alpha, selection });

/** TEST two minutes in, with the frame before drawn. */
function playing(): Session {
  const session = createSession(TEST, { seed: 1 });
  for (let i = 0; i < 150; i++) advance(session, 8 * TICK_S);
  return session;
}

describe('frameWork (review-fixes 1.6)', () => {
  it('does everything for the first frame', () => {
    expect(frameWork(null, stateOf(playing()))).toEqual({ aircraft: true, overlays: true });
  });

  it('paused with nothing changed, asks for no redraw', () => {
    const session = playing();
    session.controls.paused = true;
    const last = stateOf(session);
    advance(session, 1 / 60);
    expect(frameWork(last, stateOf(session))).toEqual(NOTHING);
  });

  it('a new selection while paused: the overlays, so its path ahead shows', () => {
    const session = playing();
    session.controls.paused = true;
    const callsign = session.current[0]?.callsign;
    if (callsign === undefined) throw new Error('no aircraft to select');
    expect(frameWork(stateOf(session), stateOf(session, click(emptySelection, callsign, false)))).toEqual({ aircraft: false, overlays: true });
  });

  it('a command while paused: everything, though no tick has run', () => {
    const session = playing();
    session.controls.paused = true;
    const [last, tick] = [stateOf(session), session.sim.world.tick];
    expect(submit(session, 'DAL4 hold').ok).toBe(true);
    expect(session.sim.world.tick).toBe(tick);
    expect(frameWork(last, stateOf(session))).toEqual({ aircraft: true, overlays: true });
  });

  it('between two ticks: the aircraft only; with the next tick, everything', () => {
    const session = playing();
    session.controls.speed = 1;
    advance(session, 0.5 * TICK_S);
    let last = stateOf(session);
    advance(session, 0.25 * TICK_S);
    expect(frameWork(last, stateOf(session))).toEqual({ aircraft: true, overlays: false });
    last = stateOf(session);
    advance(session, 0.5 * TICK_S);
    expect(frameWork(last, stateOf(session))).toEqual({ aircraft: true, overlays: true });
  });

  it('ended by the player: nothing more', () => {
    const session = playing();
    endByPlayer(session);
    const last = stateOf(session);
    advance(session, 1 / 60);
    expect(frameWork(last, stateOf(session))).toEqual(NOTHING);
  });
});
