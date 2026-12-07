// The game's side panel (PLAN 1.13): pause and speed, the flight strips (3A.6), the selected
// aircraft's cards, the event log and the dev console; and the status bar across the top (3A.6):
// clock, configuration, tower's pending requests, the counts. DOM only, kept thin: what to show
// comes from the pure modules (strips.ts, status-bar.ts, card.ts, event-log.ts, console.ts);
// main.ts wires it to the session.

import type { ParseError } from '../../sim/terse.ts';
import { emptyHistory, recall, remember, type History } from './console.ts';
import type { PanelCard } from './card.ts';
import type { LogLine } from './event-log.ts';
import type { StatusBar } from './status-bar.ts';
import type { Strip, StripBay } from './strips.ts';

/** The log keeps this many lines on the page; older ones are dropped. */
const LOG_LIMIT = 500;
export const SPEEDS = [1, 2, 4] as const;

export interface SidePanelHandlers {
  /** Enter in the console. Return the parse error to show (the input is kept), or null when applied. */
  onSubmit(text: string): ParseError | null;
  onTogglePause(): void;
  onSpeed(speed: number): void;
  /** "End session", clicked twice within END_CONFIRM_MS (3A.5). */
  onEnd(): void;
  /** A click on a flight strip (3A.6): select its aircraft, as a click on the map does (Shift adds). */
  onPickStrip(callsign: string, shift: boolean): void;
}

/** "End session" needs a second click within this to end it (3A.5; Q: click twice). */
export const END_CONFIRM_MS = 3000;

export interface SidePanel {
  element: HTMLElement;
  /** The pause button's label (the status bar shows the clock and "PAUSED"). */
  setPaused(paused: boolean): void;
  setSpeed(speed: number): void;
  /** The flight strips (strips.ts); a selected aircraft's strip edged in its selection colour. */
  setStrips(bay: StripBay, colors: ReadonlyMap<string, string>): void;
  /** Tower's exit priorities, one line (card.ts exitPrioritiesText); null hides it. */
  setExitPriorities(text: string | null): void;
  /** One card per selected aircraft (card.ts); none hides the area. */
  setCards(cards: PanelCard[]): void;
  appendLines(lines: LogLine[]): void;
  /** The console's text (for pre-filling a callsign); setting it keeps focus where it is. */
  getInput(): string;
  setInput(text: string): void;
  /** Puts the cursor in the console, at the end of its text. */
  focusInput(): void;
  /** A banner over the log: the sim stopped on an error. */
  showFatal(message: string): void;
  /** The session has ended (3A.5): the pause, speed and End controls go inactive. */
  setEnded(): void;
}

export function buildSidePanel(title: string, handlers: SidePanelHandlers): SidePanel {
  const side = el('aside', 'side');

  // Pause, speed, End (the clock is in the status bar).
  const bar = el('div', 'bar');
  const pause = el('button', 'pause', 'Pause (P)');
  pause.addEventListener('click', () => handlers.onTogglePause());
  const speeds = el('span', 'speeds');
  const speedButtons = SPEEDS.map((s) => {
    const b = el('button', '', `${s}×`);
    b.addEventListener('click', () => handlers.onSpeed(s));
    speeds.append(b);
    return { speed: s, button: b };
  });
  // End session (3A.5): the first click arms it for END_CONFIRM_MS, the second ends.
  const end = el('button', 'end', 'End session');
  let armed: number | null = null;
  const disarm = () => {
    if (armed !== null) window.clearTimeout(armed);
    armed = null;
    end.textContent = 'End session';
    end.classList.remove('armed');
  };
  end.addEventListener('click', () => {
    if (armed === null) {
      end.textContent = 'Really end? (click again)';
      end.classList.add('armed');
      armed = window.setTimeout(disarm, END_CONFIRM_MS);
      return;
    }
    disarm();
    handlers.onEnd();
  });
  bar.append(el('h1', '', title), pause, speeds, end);

  // Flight strips (3A.6): Departures, then Arrivals. A click selects; delegated, as they're redrawn.
  const strips = el('div', 'strips');
  strips.addEventListener('click', (ev) => {
    const strip = ev.target instanceof Element ? ev.target.closest<HTMLElement>('.strip') : null;
    const callsign = strip?.dataset.callsign;
    if (callsign !== undefined) handlers.onPickStrip(callsign, ev.shiftKey);
  });

  // Tower's exit priorities (P.19); hidden with none set.
  const exits = el('p', 'exits');
  exits.hidden = true;

  // Cards for the selected aircraft (card.ts); hidden with none.
  const cards = el('div', 'cards');
  cards.hidden = true;

  // Log.
  const log =el('ol', 'log');
  const fatal = el('p', 'fatal');
  fatal.hidden = true;

  // Console.
  const form = el('form', 'console');
  const input = el('input', '');
  input.type = 'text';
  input.name = 'command';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.placeholder = 'e.g. DAL4 taxi 31L via A R:KE hs B';
  input.setAttribute('aria-label', 'Dev console: terse command');
  const error = el('p', 'error');
  error.hidden = true;
  const hint = el('p', 'hint', 'Enter applies · ↑/↓ history · Esc leaves the console, Enter comes back. On the map: click an aircraft, T asks tower for its crossing, P pauses. Route it: click along taxiways, Option-click marks a hold-short or crossing, Enter or right-click sends, Backspace undoes, Esc drops it; H hold, C continue, M monitor.');
  form.append(input, error, hint);

  let history: History = emptyHistory();
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = input.value;
    if (text.trim() === '') return;
    const problem = handlers.onSubmit(text);
    history = remember(history, text);
    if (problem) {
      showError(text, problem);
      return;
    }
    error.hidden = true;
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const r = recall(history, ev.key === 'ArrowUp' ? 'up' : 'down', input.value);
      history = r.history;
      input.value = r.text;
    } else if (ev.key === 'Escape') {
      input.blur();
    }
  });
  input.addEventListener('input', () => {
    error.hidden = true;
  });

  function showError(text: string, problem: ParseError): void {
    const at = text.trimStart();
    const lead = text.length - at.length;
    // parseTerse's offset is into the trimmed text; select the token it points at.
    const start = lead + problem.offset;
    const end = start >= text.length ? text.length : start + (/^\S+/.exec(text.slice(start))?.[0].length ?? 0);
    error.textContent = problem.message;
    error.hidden = false;
    input.focus();
    input.setSelectionRange(start, end);
  }

  side.append(bar, strips, exits, cards, fatal, log, form);

  let lastStrips = '';
  let lastCards = '';
  return {
    element: side,
    setPaused(paused) {
      pause.textContent = paused ? 'Resume (P)' : 'Pause (P)';
    },
    setSpeed(speed) {
      for (const { speed: s, button } of speedButtons) button.classList.toggle('on', s === speed);
    },
    setStrips(bay, colors) {
      // Redrawn only when something shown changes, so a scrolled bay stays where it is.
      const key = JSON.stringify([bay, [...colors]]);
      if (key === lastStrips) return;
      lastStrips = key;
      const group = (title: string, list: Strip[]) => [el('h2', '', `${title} (${list.length})`), ...list.map((s) => stripElement(s, colors.get(s.callsign)))];
      strips.replaceChildren(...group('Departures', bay.departures), ...group('Arrivals', bay.arrivals));
    },
    setExitPriorities(text) {
      exits.hidden = text === null;
      exits.textContent = text ?? '';
    },
    setCards(list) {
      // Redrawn only when the text changes, so a scrolled list stays where it is.
      const key = JSON.stringify(list);
      if (key === lastCards) return;
      lastCards = key;
      cards.hidden = list.length === 0;
      cards.replaceChildren(
        ...list.map((c) => {
          const card = el('section', 'card');
          card.style.borderLeftColor = c.color;
          card.append(el('h2', '', c.header), ...c.lines.map((l) => el('p', '', l)));
          return card;
        }),
      );
    },
    appendLines(lines) {
      if (lines.length === 0) return;
      const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 4;
      for (const line of lines) {
        const item = el('li', line.kind);
        item.append(el('time', '', line.time), document.createTextNode(` ${line.kind === 'player' ? '› ' : ''}${line.text}`));
        log.append(item);
      }
      while (log.childElementCount > LOG_LIMIT) log.firstElementChild?.remove();
      if (atBottom) log.scrollTop = log.scrollHeight;
    },
    getInput: () => input.value,
    focusInput() {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    },
    setInput(text) {
      input.value = text;
      error.hidden = true;
    },
    showFatal(message) {
      fatal.textContent = message;
      fatal.hidden = false;
    },
    setEnded() {
      for (const b of [pause, end, ...speedButtons.map((x) => x.button)]) b.disabled = true;
      end.textContent = 'Session over';
    },
  };
}

/** One strip: callsign, type, where, flags and handoff; then the route as understood; then crossing and gate, if any. */
function stripElement(s: Strip, color: string | undefined): HTMLElement {
  const strip = el('div', color === undefined ? 'strip' : 'strip selected');
  strip.dataset.callsign = s.callsign;
  strip.setAttribute('role', 'button');
  if (color !== undefined) strip.style.borderLeftColor = color;
  const head = el('p', 'head');
  head.append(el('b', '', s.callsign), document.createTextNode(` ${s.type} ${s.where}`));
  for (const tag of [...s.flags, ...(s.handoff === null ? [] : [s.handoff])]) head.append(el('span', 'tag', tag));
  strip.append(head, el('p', s.route === null ? 'route none' : 'route', s.route ?? 'no taxi given'));
  for (const line of [s.crossing, s.gate]) if (line !== null) strip.append(el('p', 'note', line));
  return strip;
}

/**
 * The status bar across the top (3A.6; PRD §5 layout C): the clock (with "PAUSED"), the runway
 * configuration, tower's pending crossing requests and the counts. ATIS (3C.1) and notices (3B.5)
 * come later.
 */
export interface StatusBarView {
  element: HTMLElement;
  set(bar: StatusBar, paused: boolean): void;
}

export function buildStatusBar(): StatusBarView {
  const element = el('header', 'status');
  const clock = el('span', 'clock', '0:00');
  const config = el('span', 'config');
  const tower = el('span', 'tower');
  const counts = el('span', 'counts');
  element.append(clock, config, tower, counts);
  return {
    element,
    set(bar, paused) {
      clock.textContent = paused ? `${bar.clock} · PAUSED` : bar.clock;
      clock.classList.toggle('paused', paused);
      config.textContent = bar.config;
      tower.textContent = bar.tower;
      counts.textContent = bar.counts;
    },
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
