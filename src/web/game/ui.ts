// The game's side panel (PLAN 1.13): sim clock, pause and speed, the live counters' slot, the
// event log and the dev console. DOM only, kept thin: what to show comes from the pure modules
// (counters.ts, event-log.ts, console.ts); main.ts wires it to the session.

import type { ParseError } from '../../sim/terse.ts';
import { emptyHistory, recall, remember, type History } from './console.ts';
import type { PanelCard } from './card.ts';
import type { CounterRow } from './counters.ts';
import type { LogLine } from './event-log.ts';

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
}

/** "End session" needs a second click within this to end it (3A.5; Q: click twice). */
export const END_CONFIRM_MS = 3000;

export interface SidePanel {
  element: HTMLElement;
  setClock(text: string, paused: boolean): void;
  setSpeed(speed: number): void;
  setCounters(rows: CounterRow[]): void;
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

  // Clock, pause, speed.
  const bar = el('div', 'bar');
  const clock = el('span', 'clock', '0:00');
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
  bar.append(el('h1', '', title), clock, pause, speeds, end);

  // Counters (counters.ts, over the sim's score).
  const counters = el('dl', 'counters');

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

  side.append(bar, counters, exits, cards, fatal, log, form);

  let lastCounters = '';
  let lastCards = '';
  return {
    element: side,
    setClock(text, paused) {
      clock.textContent = paused ? `${text} · PAUSED` : text;
      clock.classList.toggle('paused', paused);
      pause.textContent = paused ? 'Resume (P)' : 'Pause (P)';
    },
    setSpeed(speed) {
      for (const { speed: s, button } of speedButtons) button.classList.toggle('on', s === speed);
    },
    setCounters(rows) {
      const key = rows.map((r) => `${r.label}=${r.value}`).join('|');
      if (key === lastCounters) return;
      lastCounters = key;
      counters.replaceChildren(...rows.flatMap((r) => [el('dt', '', r.label), el('dd', '', r.value)]));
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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
