import { describe, expect, it } from 'vitest';
import { mapClick, type MapClickInput } from './map-click.ts';
import { click, emptySelection } from './selection.ts';

const AAL1 = click(emptySelection, 'AAL1', false);
const base: MapClickInput = { selection: AAL1, drawing: true, primaryOnGround: true, callsign: null, shift: false, alt: false, snap: () => 'n1' };
const callsigns = (r: ReturnType<typeof mapClick>) => (r.kind === 'select' ? r.selection.map((s) => s.callsign) : r.kind);

describe('mapClick', () => {
  it('near a node, with the primary on ground: the route goes on to it; Option-click marks it while one is drawn, else nothing', () => {
    expect(mapClick(base)).toEqual({ kind: 'extend', node: 'n1' });
    expect(mapClick({ ...base, drawing: false })).toEqual({ kind: 'extend', node: 'n1' });
    expect(mapClick({ ...base, alt: true })).toEqual({ kind: 'mark', node: 'n1' });
    expect(mapClick({ ...base, alt: true, drawing: false })).toEqual({ kind: 'none' });
  });

  it('an aircraft hit, a Shift-click, or a primary off ground: the selection rules, without snapping', () => {
    const snap = () => {
      throw new Error('snapped');
    };
    expect(callsigns(mapClick({ ...base, callsign: 'BAW2', snap }))).toEqual(['BAW2']);
    expect(callsigns(mapClick({ ...base, callsign: 'BAW2', shift: true, snap }))).toEqual(['AAL1', 'BAW2']);
    expect(callsigns(mapClick({ ...base, shift: true, snap }))).toEqual([]);
    expect(callsigns(mapClick({ ...base, primaryOnGround: false, snap }))).toEqual([]);
  });

  it("near no node while a route is drawn (a gate, the ramp, mid-taxiway): keeps the route and the selection, and says so; Option-click too (3A.12, F1)", () => {
    const missed = { kind: 'missed', message: 'no taxiway there (Esc drops the route)' };
    expect(mapClick({ ...base, snap: () => null })).toEqual(missed);
    expect(mapClick({ ...base, alt: true, snap: () => null })).toEqual(missed);
  });

  it('near no node, with no route drawn: deselects', () => {
    expect(callsigns(mapClick({ ...base, drawing: false, snap: () => null }))).toEqual([]);
    expect(callsigns(mapClick({ ...base, drawing: false, alt: true, snap: () => null }))).toEqual([]);
  });
});
