// Drawing a route with the mouse (3A.2): the pure part. Clicks snap to the taxi graph and extend a
// draft; marks, undo, trimming to where the aircraft is now, and the text sent to the console.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { edgesAt, indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, getAircraft } from '../../sim/sim.ts';
import { sayRoute } from '../../sim/say-route.ts';
import { findRoute } from '../../sim/test/routes.ts';
import { toTerse } from '../../voice/answer.ts';
import { draftShape, extendTo, nearestNode, sendText, startDraft, toggleMarkAt, trimTo, undo, type Draft } from './route-draw.ts';
import { createSession, submit } from './session.ts';

const TEST = indexAirport(loadAirport(testAirport));

function at(node: string): [number, number] {
  const n = TEST.nodes.get(node);
  if (!n) throw new Error(`no node ${node}`);
  return [n.x, n.y];
}

/** The point `m` metres from `from` toward `to`, on a straight TEST edge between them, to 1e-6. */
function along(from: string, to: string, m: number): unknown[] {
  const [a, b] = [at(from), at(to)];
  const t = m / Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [expect.closeTo(a[0] + (b[0] - a[0]) * t, 6), expect.closeTo(a[1] + (b[1] - a[1]) * t, 6)];
}

describe('nearestNode', () => {
  it('snaps to the nearest node on an open taxiway within the radius, and to nothing beyond it', () => {
    const [x, y] = at('aC');
    expect(nearestNode(TEST, [x + 3, y - 2], 10)).toBe('aC');
    expect(nearestNode(TEST, [x + 30, y + 400], 10)).toBeNull();
  });

  it('finds nothing at two clicks a player routing a T8 arrival home makes: its highlighted gate, and midway along B (3A.12 reproduction, KJFK)', () => {
    // 12 px (main.ts SNAP_PX) at KJFK's fitted zoom is ~70–90 m; 91 m is the generous end. Before
    // 3A.12 a miss deselected, dropping the route; now a route being drawn is kept (map-click.ts,
    // investigations/click-route-ramps.md).
    const kjfk = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
    const gate14 = kjfk.nodes.get('n9020941104'); // T8 gate 14 (g974788090): 262 m from a snappable node
    const b = kjfk.edges.get('w162535324-n45366573-n1744051798'); // taxiway B, the playtest's way home to NC: its middle is 151 m from one
    if (!gate14 || !b) throw new Error('KJFK: no gate 14 node or edge B');
    expect(nearestNode(kjfk, [gate14.x, gate14.y], 91)).toBeNull();
    expect(nearestNode(kjfk, [-1036.7, 587.7], 91)).toBeNull();
  });

  it('ignores nodes that only ramp lanes or runways meet', () => {
    // l7A is a ramp-lane node; r1C is on runway 9/27, met by taxiway C (so it counts).
    const [x, y] = at('l7A');
    expect(nearestNode(TEST, [x, y], 5)).toBeNull();
    expect(nearestNode(TEST, at('r1C'), 5)).toBe('r1C');
  });

  it('snaps to a ramp entrance over a node a few metres from it, even a click nearer that node (playtest: KJFK KF)', () => {
    const kjfk = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
    const kf = kjfk.airport.rampHandoffs.find((h) => h.name === 'KF');
    const entrance = kf && kjfk.nodes.get(kf.node);
    const beside = kjfk.nodes.get('n9317063253');
    if (!kf || !entrance || !beside) throw new Error('KJFK: no entrance KF or its neighbour');
    expect(Math.hypot(beside.x - entrance.x, beside.y - entrance.y)).toBeLessThan(8);
    // Just past the neighbour, away from the entrance: the neighbour is nearer, the entrance meant.
    const click: [number, number] = [beside.x + (beside.x - entrance.x) * 0.5, beside.y + (beside.y - entrance.y) * 0.5];
    expect(nearestNode(kjfk, click, 60)).toBe(kf.node);
  });

  it('keeps the nearest node where no destination is close beside it (KJFK M: its neighbour is ~56 m away)', () => {
    const kjfk = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
    const beside = kjfk.nodes.get('n45348597');
    if (!beside) throw new Error('KJFK: no node n45348597');
    expect(nearestNode(kjfk, [beside.x, beside.y], 60)).toBe('n45348597');
  });
});

/** 3A.1's test path: a T1 departure out of ramp entrance 7, along A to 27's line (A9 to a9H). */
const DEP27 = {
  nodes: ['rb7', 'a7', 'aD', 'aTB', 'aC', 'aTC', 'aJ', 'aH1', 'r2A', 'aH2', 'aP1', 'aP2', 'aE', 'a9I', 'a9H'],
  edges: ['rb7-a7', 'a7-aD', 'aD-aTB', 'aTB-aC', 'aC-aTC', 'aTC-aJ', 'aJ-aH1', 'aH1-r2A', 'r2A-aH2', 'aH2-aP1', 'aP1-aP2', 'aP2-aE', 'aE-a9I', 'a9I-a9H'],
};
const AT_RAMP_7 = { node: 'rb7', arrivedVia: 'rb7-l7A', terminal: 'T1' };

function extended(draft: Draft, ...nodes: string[]): Draft {
  return nodes.reduce((d, n) => {
    const next = extendTo(TEST, d, n);
    if (!next) throw new Error(`can't extend to ${n}`);
    return next;
  }, draft);
}

describe('extendTo and undo', () => {
  it("one click at 27's hold line draws the shortest way there; clicking a junction first gives the same", () => {
    const one = extended(startDraft('DAL4', AT_RAMP_7), 'a9H');
    expect({ nodes: one.nodes, edges: one.edges }).toEqual(DEP27);
    const two = extended(startDraft('DAL4', AT_RAMP_7), 'aC', 'a9H');
    expect({ nodes: two.nodes, edges: two.edges }).toEqual(DEP27);
    expect(two.legs).toEqual([4, 14]);
  });

  it('never reverses or reuses an edge: from aC, the node just passed (aTB) is unreachable', () => {
    expect(extendTo(TEST, extended(startDraft('DAL4', AT_RAMP_7), 'aC'), 'aTB')).toBeNull();
  });

  it('a click on the draft\'s own end changes nothing', () => {
    const d = extended(startDraft('DAL4', AT_RAMP_7), 'aC');
    expect(extendTo(TEST, d, 'aC')).toBe(d);
  });

  it('undo removes exactly the last leg, and from an empty draft does nothing', () => {
    const two = extended(startDraft('DAL4', AT_RAMP_7), 'aC', 'a9H');
    const back = undo(two);
    expect({ nodes: back.nodes, edges: back.edges, legs: back.legs }).toEqual({ nodes: DEP27.nodes.slice(0, 5), edges: DEP27.edges.slice(0, 4), legs: [4] });
    const empty = startDraft('DAL4', AT_RAMP_7);
    expect(undo(empty)).toBe(empty);
  });
});

describe('marks', () => {
  it('Alt-click marks a crossing at a runway hold line (aH1, hold line hAW), a hold-short anywhere else (aTB), and again clears it', () => {
    const d = extended(startDraft('DAL4', AT_RAMP_7), 'a9H');
    const marked = toggleMarkAt(TEST, toggleMarkAt(TEST, d, 'aH1'), 'aTB');
    expect({ crossings: marked.crossings, holdShorts: marked.holdShorts }).toEqual({ crossings: [7], holdShorts: [3] });
    const cleared = toggleMarkAt(TEST, toggleMarkAt(TEST, marked, 'aH1'), 'aTB');
    expect({ crossings: cleared.crossings, holdShorts: cleared.holdShorts }).toEqual({ crossings: [], holdShorts: [] });
  });

  it('ignores a node off the draft', () => {
    const d = extended(startDraft('DAL4', AT_RAMP_7), 'aC');
    expect(toggleMarkAt(TEST, d, 'dI')).toBe(d);
  });

  it('undo drops the marks on the leg it removes', () => {
    const d = toggleMarkAt(TEST, toggleMarkAt(TEST, extended(startDraft('DAL4', AT_RAMP_7), 'aC', 'a9H'), 'aTB'), 'aH1');
    expect(undo(d).holdShorts).toEqual([3]);
    expect(undo(d).crossings).toEqual([]);
  });
});

describe('trimTo: the draft from where the aircraft is now', () => {
  const marked = () => toggleMarkAt(TEST, toggleMarkAt(TEST, extended(startDraft('DAL4', AT_RAMP_7), 'a9H'), 'aTB'), 'aH1');

  it('where it was: the whole draft', () => {
    const t = trimTo(marked(), AT_RAMP_7);
    expect(t).toMatchObject({ ok: true, from: 0, drawn: DEP27, marks: { holdShorts: [3], crossings: [7] } });
  });

  it('moved two nodes along it: sliced there, marks shifted', () => {
    const t = trimTo(marked(), { node: 'aD', arrivedVia: 'a7-aD', terminal: 'T1' });
    expect(t).toMatchObject({ ok: true, from: 2, drawn: { nodes: DEP27.nodes.slice(2), edges: DEP27.edges.slice(2) }, marks: { holdShorts: [1], crossings: [5] } });
  });

  it("off it, or already at its end: a reason", () => {
    expect(trimTo(marked(), { node: 'dI', arrivedVia: 'aD-dI', terminal: 'T1' })).toMatchObject({ ok: false, reason: expect.stringMatching(/left the drawn route/) });
    expect(trimTo(marked(), { node: 'a9H', arrivedVia: 'a9I-a9H', terminal: 'T1' })).toMatchObject({ ok: false, reason: expect.stringMatching(/end of the drawn route/) });
  });
});

describe('sendText', () => {
  it("is 3A.1's clearance for the draft as console text; submitted, the aircraft gets the taxi and the crossing, with no unable", () => {
    const d = toggleMarkAt(TEST, extended(startDraft('DAL4', AT_RAMP_7), 'a9H'), 'aH1');
    const sent = sendText(TEST, d, AT_RAMP_7);
    const said = sayRoute(TEST, AT_RAMP_7, DEP27, { holdShorts: [], crossings: [7] });
    if (!said.ok || !sent.ok) throw new Error('not said');
    expect(sent.text).toBe(toTerse({ type: 'transmission', callsign: 'DAL4', instructions: said.instructions }));

    const session = createSession(loadAirport(testAirport), { seed: 1 });
    addAircraft(session.sim, { callsign: 'DAL4', type: 'A320', terminal: 'T1', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    const result = submit(session, sent.text);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.lines.filter((l) => l.kind === 'unable')).toEqual([]);
    const view = getAircraft(session.sim, 'DAL4');
    expect(view.clearance?.path.edges).toEqual(DEP27.edges);
    expect(view.crossings.map((c) => c.runways)).toEqual([['18/36']]);
  });

  it("where it can't be said, the reason and the draft's own node index", () => {
    // A hold-short marked on 18/36 at r2A (index 8), where none holds. (A draft ending mid-taxiway
    // was the example before 3D.4; it's now sent to its last junction.)
    const d = toggleMarkAt(TEST, extended(startDraft('DAL4', AT_RAMP_7), 'a9H'), 'r2A');
    expect(sendText(TEST, d, AT_RAMP_7)).toMatchObject({ ok: false, at: 8 });
    // The same, from two nodes on: still the draft's index 8, not the trimmed path's 6.
    expect(sendText(TEST, d, { node: 'aD', arrivedVia: 'a7-aD', terminal: 'T1' })).toMatchObject({ ok: false, at: 8 });
  });
});

describe('draftShape: what the map draws', () => {
  it('the line along the drawn edges from the first node to the last, and each mark and a failure at its node', () => {
    const d = { ...toggleMarkAt(TEST, toggleMarkAt(TEST, extended(startDraft('DAL4', AT_RAMP_7), 'a9H'), 'aTB'), 'aH1'), failAt: 4 };
    const shape = draftShape(TEST, d);
    expect(shape.line[0]).toEqual(at('rb7'));
    expect(shape.line.at(-1)).toEqual(at('a9H'));
    expect(shape.line.length).toBeGreaterThanOrEqual(DEP27.nodes.length);
    // Marked at aTB, before the 200 m edge into aC with no hold line: drawn where it stops, 50 m
    // short of aC (3D.4; at aTB itself before).
    expect(shape.holdShorts).toEqual([along('aTB', 'aC', 150)]);
    expect(shape.tail).toEqual([]);
    expect(shape.stop).toBeNull();
    expect(shape.crossings).toEqual([at('aH1')]);
    expect(shape.failAt).toEqual(at('aC'));
    expect(draftShape(TEST, startDraft('DAL4', AT_RAMP_7)).line).toEqual([at('rb7')]);
  });
});

describe('draftShape: a draft ending off a destination (3D.4)', () => {
  it('draws what is sent up to its last junction, the rest faded (tail), and where it stops at the limit: B, then G to gS', () => {
    const onB = { node: 'bC', arrivedVia: 'cHS-bC', terminal: null };
    const d = extended(extended(startDraft('DAL4', onB), 'bF'), 'gS');
    expect(d.nodes).toEqual(['bC', 'bE2', 'bF', 'gS']);
    const shape = draftShape(TEST, d);
    expect(shape.line.at(-1)).toEqual(at('bF'));
    expect(shape.tail[0]).toEqual(at('bF'));
    expect(shape.tail.at(-1)).toEqual(at('gS'));
    // Holding short of G: 50 m short of bF on the 200 m edge in from bE2.
    expect(shape.stop).toEqual(along('bE2', 'bF', 150));
  });
});

describe('at KJFK', () => {
  const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

  it("a leg stays on its taxiway: it never leaves A by an unnamed fillet to come back onto A, which no clearance can say (3A.2's browser check, SAS812 at NA)", () => {
    const handoff = KJFK.airport.rampHandoffs.find((h) => h.name === 'NA');
    const lane = handoff && edgesAt(KJFK, handoff.node).find((e) => e.kind === 'rampLane');
    if (!handoff || !lane) throw new Error('no NA, or no ramp lane into it');
    const start = { node: handoff.node, arrivedVia: lane.id, terminal: 'T1' };
    const bot = findRoute(KJFK, start, { kind: 'runway', end: '31L' }, null);
    if (!bot) throw new Error('the bot finds no route from NA to 31L');
    // Click where each of the bot's taxiways begins, then at the end.
    const name = (i: number) => KJFK.edges.get(bot.path.edges[i] ?? '')?.name;
    const clicks = bot.path.nodes.filter((_, i) => i > 0 && i < bot.path.edges.length && name(i) !== undefined && name(i) !== name(i - 1));
    let d = startDraft('SAS812', start);
    for (const n of [...clicks, bot.path.nodes.at(-1) ?? '']) {
      const next = extendTo(KJFK, d, n);
      if (!next) throw new Error(`can't extend to ${n}`);
      d = next;
    }
    expect(d.edges.map((e) => KJFK.edges.get(e)?.name ?? '·').join(' ')).toBe(bot.path.edges.map((e) => KJFK.edges.get(e)?.name ?? '·').join(' '));
    expect(d.edges).toEqual(bot.path.edges);
    expect(sendText(KJFK, d, start)).toMatchObject({ ok: true });
  });
});
