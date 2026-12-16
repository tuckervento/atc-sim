import { describe, expect, it } from 'vitest';
import { hotkeyFor, type KeyPress } from './hotkeys.ts';

const key = (k: string, more: Partial<KeyPress> = {}): KeyPress => ({ key: k, inTextField: false, ctrl: false, meta: false, alt: false, repeat: false, drawing: false, helpOpen: false, ...more });

describe('hotkeyFor', () => {
  it('R requests a crossing, T calls a tug (3A.8, Q), P pauses, Escape deselects, Enter goes to the console, either case', () => {
    expect(hotkeyFor(key('r'))).toBe('request-crossing');
    expect(hotkeyFor(key('R'))).toBe('request-crossing');
    expect(hotkeyFor(key('t'))).toBe('tow');
    expect(hotkeyFor(key('T'))).toBe('tow');
    expect(hotkeyFor(key('p'))).toBe('toggle-pause');
    expect(hotkeyFor(key('P'))).toBe('toggle-pause');
    expect(hotkeyFor(key('Escape'))).toBe('deselect');
    // Q (BACKLOG): "pressing enter should switch to the text box if it doesn't have focus".
    expect(hotkeyFor(key('Enter'))).toBe('focus-console');
    expect(hotkeyFor(key('x'))).toBeNull();
    // Space is push-to-talk (Phase 2 PLAN, 2.6), not pause.
    expect(hotkeyFor(key(' '))).toBe('push-to-talk');
  });

  it('1, 2 and 4 set the speed (P.17; Q: "i want to press 1 2 and 4 to automatically make the game switch to those speeds"), not in the console', () => {
    expect(hotkeyFor(key('1'))).toBe('speed-1');
    expect(hotkeyFor(key('2'))).toBe('speed-2');
    expect(hotkeyFor(key('4'))).toBe('speed-4');
    expect(hotkeyFor(key('3'))).toBeNull();
    for (const k of ['1', '2', '4']) {
      expect(hotkeyFor(key(k, { inTextField: true }))).toBeNull();
      expect(hotkeyFor(key(k, { meta: true }))).toBeNull();
    }
  });

  it('8 sets 8×, and A turns the Auto speed on or off, either case (3A.26); not in the console', () => {
    expect(hotkeyFor(key('8'))).toBe('speed-8');
    expect(hotkeyFor(key('a'))).toBe('toggle-auto');
    expect(hotkeyFor(key('A'))).toBe('toggle-auto');
    for (const k of ['8', 'a']) expect(hotkeyFor(key(k, { inTextField: true }))).toBeNull();
  });

  it('gives nothing while typing in the console, with a modifier held (the browser keeps Cmd+P, Ctrl+T), or on auto-repeat', () => {
    // Space in the console types a space.
    for (const k of [' ', 't', 'p', 'Escape', 'Enter']) {
      expect(hotkeyFor(key(k, { inTextField: true }))).toBeNull();
      expect(hotkeyFor(key(k, { ctrl: true }))).toBeNull();
      expect(hotkeyFor(key(k, { meta: true }))).toBeNull();
      expect(hotkeyFor(key(k, { alt: true }))).toBeNull();
      expect(hotkeyFor(key(k, { repeat: true }))).toBeNull();
    }
  });

  it('H holds position, C continues, M monitors (3A.2), either case; not in the console', () => {
    expect(hotkeyFor(key('h'))).toBe('hold-position');
    expect(hotkeyFor(key('H'))).toBe('hold-position');
    expect(hotkeyFor(key('c'))).toBe('continue');
    expect(hotkeyFor(key('C'))).toBe('continue');
    expect(hotkeyFor(key('m'))).toBe('monitor');
    expect(hotkeyFor(key('M'))).toBe('monitor');
    for (const k of ['h', 'c', 'm', 'Backspace']) expect(hotkeyFor(key(k, { inTextField: true, drawing: true }))).toBeNull();
  });

  it('while a route is drawn (3A.2): Enter sends it, Escape drops it, Backspace undoes the last leg; otherwise Enter and Escape are as before and Backspace is nothing', () => {
    expect(hotkeyFor(key('Enter', { drawing: true }))).toBe('send-route');
    expect(hotkeyFor(key('Escape', { drawing: true }))).toBe('cancel-route');
    expect(hotkeyFor(key('Backspace', { drawing: true }))).toBe('undo-leg');
    expect(hotkeyFor(key('Enter'))).toBe('focus-console');
    expect(hotkeyFor(key('Escape'))).toBe('deselect');
    expect(hotkeyFor(key('Backspace'))).toBeNull();
  });

  it('L toggles the radio log (3A.7, Q), either case, drawing or not; not in the console', () => {
    expect(hotkeyFor(key('l'))).toBe('toggle-radio-log');
    expect(hotkeyFor(key('L'))).toBe('toggle-radio-log');
    expect(hotkeyFor(key('l', { drawing: true }))).toBe('toggle-radio-log');
    expect(hotkeyFor(key('l', { inTextField: true }))).toBeNull();
  });

  it('? toggles the help screen (3A.15), not in the console; Escape closes it when it is open, before deselecting or dropping a route', () => {
    expect(hotkeyFor(key('?'))).toBe('toggle-help');
    expect(hotkeyFor(key('?', { inTextField: true }))).toBeNull();
    expect(hotkeyFor(key('Escape', { helpOpen: true }))).toBe('toggle-help');
    expect(hotkeyFor(key('Escape', { helpOpen: true, drawing: true }))).toBe('toggle-help');
    expect(hotkeyFor(key('Escape'))).toBe('deselect');
  });
});
