import { describe, expect, it } from 'vitest';
import { SELECTION_PALETTE } from '../map/style.ts';
import { clear, click, emptySelection, primary, prune } from './selection.ts';

describe('selection', () => {
  it('a plain click on an aircraft selects just it, dropping the others', () => {
    let sel = click(emptySelection, 'AAL1', false);
    sel = click(sel, 'BAW2', true);
    sel = click(sel, 'DAL3', true);
    sel = click(sel, 'BAW2', false);
    expect(sel.map((s) => s.callsign)).toEqual(['BAW2']);
    expect(primary(sel)).toBe('BAW2');
  });

  it('Shift+click adds an unselected aircraft, which becomes the primary, in a color of its own', () => {
    const one = click(emptySelection, 'AAL1', false);
    const two = click(one, 'BAW2', true);
    expect(two.map((s) => s.callsign)).toEqual(['AAL1', 'BAW2']);
    expect(primary(two)).toBe('BAW2');
    expect(two[0]!.color).toBe(SELECTION_PALETTE[0]);
    expect(two[1]!.color).not.toBe(two[0]!.color);
  });

  it('Shift+click on a selected aircraft removes it', () => {
    let sel = click(emptySelection, 'AAL1', false);
    sel = click(sel, 'BAW2', true);
    sel = click(sel, 'AAL1', true);
    expect(sel.map((s) => s.callsign)).toEqual(['BAW2']);
  });

  it('a click on nothing clears all, with or without Shift', () => {
    let sel = click(click(emptySelection, 'AAL1', false), 'BAW2', true);
    expect(click(sel, null, false)).toEqual([]);
    expect(click(sel, null, true)).toEqual([]);
    expect(primary(click(sel, null, false))).toBeNull();
  });

  it('clear empties the selection', () => {
    const sel = click(click(emptySelection, 'AAL1', false), 'BAW2', true);
    expect(clear(sel)).toEqual([]);
  });

  it('a color stays with its aircraft while selected, and the first one free is reused after a release', () => {
    let sel = click(emptySelection, 'AAL1', false);
    sel = click(sel, 'BAW2', true);
    sel = click(sel, 'DAL3', true);
    const colors = (s: typeof sel) => Object.fromEntries(s.map((x) => [x.callsign, x.color]));
    expect(colors(sel)).toEqual({ AAL1: SELECTION_PALETTE[0], BAW2: SELECTION_PALETTE[1], DAL3: SELECTION_PALETTE[2] });
    sel = click(sel, 'AAL1', true); // AAL1 released: its white is free
    expect(colors(sel)).toEqual({ BAW2: SELECTION_PALETTE[1], DAL3: SELECTION_PALETTE[2] });
    sel = click(sel, 'UAL4', true);
    expect(colors(sel)).toEqual({ BAW2: SELECTION_PALETTE[1], DAL3: SELECTION_PALETTE[2], UAL4: SELECTION_PALETTE[0] });
  });

  it('with every palette color in use, a new selection takes the least recently assigned', () => {
    let sel = emptySelection;
    for (let i = 0; i < SELECTION_PALETTE.length; i++) sel = click(sel, `AC${i}`, i > 0);
    sel = click(sel, 'NEW', true);
    expect(sel[sel.length - 1]!.color).toBe(SELECTION_PALETTE[0]);
    sel = click(sel, 'NEWER', true); // white was just given out again: orange is now the one given out longest ago
    expect(sel[sel.length - 1]!.color).toBe(SELECTION_PALETTE[1]);
  });

  it('the primary is the most recently clicked aircraft still selected', () => {
    let sel = click(emptySelection, 'AAL1', false);
    sel = click(sel, 'BAW2', true);
    sel = click(sel, 'DAL3', true);
    expect(primary(sel)).toBe('DAL3');
    sel = click(sel, 'DAL3', true);
    expect(primary(sel)).toBe('BAW2');
    sel = prune(sel, new Set(['AAL1']));
    expect(primary(sel)).toBe('AAL1');
  });

  it('prune drops the aircraft that are no longer present, and returns the same selection when none left', () => {
    let sel = click(emptySelection, 'AAL1', false);
    sel = click(sel, 'BAW2', true);
    sel = click(sel, 'DAL3', true);
    const pruned = prune(sel, new Set(['AAL1', 'DAL3', 'UAL9']));
    expect(pruned.map((s) => s.callsign)).toEqual(['AAL1', 'DAL3']);
    expect(pruned[0]).toBe(sel[0]);
    expect(prune(pruned, new Set(['AAL1', 'DAL3']))).toBe(pruned);
  });
});
