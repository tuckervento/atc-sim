import { describe, expect, it } from 'vitest';
import testBase from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, listAircraft, step, type Sim } from '../sim/sim.ts';
import { parseTerse } from '../sim/terse.ts';
import { liveContext, onFrequency } from './context.ts';

const airport = loadAirport(testBase);

function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

/** DAL4 taxiing with a crossing, JBU11 told to hold on a ramp lane, BAW2 at a gate under ramp. */
function scene(): Sim {
  const sim = createSim(indexAirport(airport), { seed: 1 });
  addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
  addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
  addAircraft(sim, { callsign: 'BAW2', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
  transmit(sim, 'DAL4 taxi 27 via A, cross 36');
  transmit(sim, 'JBU11 hold');
  step(sim, 20);
  return sim;
}

describe('liveContext', () => {
  it("lists the flights on ground's frequency by callsign, with status, clearance, crossings, hold and last line", () => {
    const text = liveContext(listAircraft(scene()), airport, new Map([['DAL4', 'Two seven via Alpha, cross three six, Delta four.']]));
    expect(text).toBe(
      [
        'Runway configuration: West flow: land 27 and 36, depart 27.',
        '',
        'Flights on frequency:',
        '- DAL4 "Delta four" B738, departure. Status: taxiing on A. Clearance: taxi to runway 27 via A. Cleared to cross runway 36. Last pilot transmission: "Two seven via Alpha, cross three six, Delta four."',
        '- JBU11 "JetBlue eleven" A320, departure. Status: holding position on ramp lane 7. Told to hold position.',
      ].join('\n'),
    );
  });

  it('leaves out aircraft that are not on frequency, and says so when there are none', () => {
    const views = listAircraft(scene());
    expect(views.some((v) => v.callsign === 'BAW2' && v.controller === 'ramp')).toBe(true);
    expect([...onFrequency(views)].sort()).toEqual(['DAL4', 'JBU11']);
    expect(liveContext(views.filter((v) => v.controller !== 'ground'), airport)).toMatch(/Flights on frequency:\n\(none\)$/);
  });

  it("lists a departure waiting for tower at the front of its line, which a taxi takes back, and not one lining up (3B.3)", () => {
    const sim = createSim(indexAirport(airport), { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    const dal4 = () => listAircraft(sim).find((v) => v.callsign === 'DAL4');
    for (let t = 0; t < 2000 && dal4()?.controller !== 'tower'; t++) step(sim, 1);
    expect(dal4()).toMatchObject({ controller: 'tower', recallable: true });
    expect([...onFrequency(listAircraft(sim))]).toEqual(['DAL4']);
    expect(liveContext(listAircraft(sim), airport)).toContain('With tower, waiting to line up: only a taxi clearance takes it back.');
    for (let t = 0; t < 2000 && dal4()?.status !== 'lining-up'; t++) step(sim, 1);
    expect(dal4()).toMatchObject({ status: 'lining-up', recallable: false });
    expect([...onFrequency(listAircraft(sim))]).toEqual([]);
    expect(liveContext(listAircraft(sim), airport)).toMatch(/Flights on frequency:\n\(none\)$/);
  });

  it('says turns, hold-shorts and named or unnamed destinations in words', () => {
    const [dal4] = listAircraft(scene()).filter((v) => v.callsign === 'DAL4');
    if (dal4?.clearance == null) throw new Error('DAL4 has no clearance');
    const said = (taxi: typeof dal4.clearance.taxi) => liveContext([{ ...dal4, crossings: [], clearance: { ...dal4.clearance!, taxi } }], airport);
    const via = [{ taxiway: 'A', turn: null }, { taxiway: 'B', turn: 'left' }] as const;
    expect(said({ type: 'taxi', to: { kind: 'ramp', name: 'T2' }, via: [...via], holdShort: [{ kind: 'taxiway', name: 'C' }, { kind: 'runway', name: '36' }] })).toContain(
      'Clearance: taxi to the Terminal 2 ramp via A, left on B, hold short of C and runway 36.',
    );
    expect(said({ type: 'taxi', to: { kind: 'pad', name: null }, via: [...via], holdShort: [] })).toContain('taxi to the pad via');
    expect(said({ type: 'taxi', to: { kind: 'hangar', name: null }, via: [...via], holdShort: [] })).toContain('taxi to the company hangar via');
    expect(said({ type: 'taxi', to: { kind: 'hangar', name: 'DAL' }, via: [...via], holdShort: [] })).toContain('taxi to the Delta hangar via');
    // An open taxi (3D.4): no destination; its limit, said last.
    expect(said({ type: 'taxi', to: { kind: 'limit', target: { kind: 'taxiway', name: 'C' } }, via: [...via], holdShort: [{ kind: 'runway', name: '36' }] })).toContain(
      'Clearance: taxi via A, left on B, hold short of runway 36, hold short of C (its clearance limit).',
    );
  });
});
