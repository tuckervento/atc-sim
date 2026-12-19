// The game's side panel (PLAN 1.13): pause and speed, the flight strips (3A.6), the selected
// aircraft's cards, the event log and the dev console; the status bar across the top (3A.6):
// clock, configuration, tower's pending requests, the counts; and the radio log (3A.7), a band
// under the map, hidden until L or its button shows it. DOM only, kept thin: what to show
// comes from the pure modules (strips.ts, status-bar.ts, card.ts, event-log.ts, console.ts);
// main.ts wires it to the session.

import type { ParseError } from '../../sim/terse.ts';
import type { AtisReadout } from './atis.ts';
import { emptyHistory, recall, remember, type History } from './console.ts';
import { clock, type PanelCard } from './card.ts';
import type { LogLine } from './event-log.ts';
import { follows } from './log-follow.ts';
import { filterLabel, filterLog, NOTHING_HEARD, type RadioLogEntry } from './radio-log.ts';
import type { StatusBar } from './status-bar.ts';
import type { Strip, StripBay } from './strips.ts';

/** The log keeps this many lines on the page; older ones are dropped. */
const LOG_LIMIT = 500;
export const SPEEDS = [1, 2, 4, 8] as const;

export interface SidePanelHandlers {
  /** Enter in the console. Return the parse error to show (the input is kept), or null when applied. */
  onSubmit(text: string): ParseError | null;
  onTogglePause(): void;
  onSpeed(speed: number): void;
  /** The "Auto (A)" button (3A.26): turn the Auto speed on or off, as A does. */
  onToggleAuto(): void;
  /** "End session", clicked twice within END_CONFIRM_MS (3A.5). */
  onEnd(): void;
  /** A click on a flight strip (3A.6): select its aircraft, as a click on the map does (Shift adds). */
  onPickStrip(callsign: string, shift: boolean): void;
  /** The "Radio log (L)" button (3A.7): show or hide it, as L does. */
  onToggleRadioLog(): void;
  /** The "Help (?)" button (3A.15): show or hide the help screen, as ? does. */
  onToggleHelp(): void;
}

/** "End session" needs a second click within this to end it (3A.5; Q: click twice). */
export const END_CONFIRM_MS = 3000;

export interface SidePanel {
  element: HTMLElement;
  /** The pause button's label (the status bar shows the clock and "PAUSED"). */
  setPaused(paused: boolean): void;
  setSpeed(speed: number): void;
  /** The Auto speed (3A.26), on or off; the speed picked stays lit either way. */
  setAuto(on: boolean): void;
  /** The flight strips (strips.ts) as of `tick`; a selected aircraft's strip edged in its selection colour. */
  setStrips(bay: StripBay, colors: ReadonlyMap<string, string>, tick: number): void;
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

/** `offerAuto`: whether there's an Auto button (`?autospeed=on`, 3A.26). */
export function buildSidePanel(title: string, handlers: SidePanelHandlers, offerAuto: boolean): SidePanel {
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
  const auto = el('button', 'auto', 'Auto (A)');
  auto.title = 'Drops to 1× while a pilot needs you, then back to the speed you picked';
  auto.addEventListener('click', () => handlers.onToggleAuto());
  if (offerAuto) speeds.append(auto);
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
  // The radio log's toggle (3A.7), beside L.
  const radioLog = el('button', 'radio', 'Radio log (L)');
  radioLog.addEventListener('click', () => handlers.onToggleRadioLog());
  const help = el('button', 'help', 'Help (?)');
  help.addEventListener('click', () => handlers.onToggleHelp());
  bar.append(el('h1', '', title), pause, speeds, radioLog, help, end);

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
  const log = el('ol', 'log');
  // It stays at the bottom until the player scrolls up (3A.25, log-follow.ts); then a button over
  // its bottom edge counts the lines they haven't seen, and goes back.
  const unseenButton = el('button', 'unseen');
  unseenButton.type = 'button';
  unseenButton.hidden = true;
  const logBox = el('div', 'log-box');
  logBox.append(log, unseenButton);
  let following = true;
  let lastTop = 0;
  let unseen = 0;
  const showUnseen = () => {
    if (following) unseen = 0;
    unseenButton.hidden = unseen === 0;
    unseenButton.textContent = `↓ ${unseen} new line${unseen === 1 ? '' : 's'}`;
  };
  /** Notes where the log is. Only notes: pinning it here would fight a slow scroll up, a pixel or two at a time. */
  const lookAtLog = () => {
    following = follows(following, lastTop, log);
    lastTop = log.scrollTop;
    showUnseen();
  };
  const logToBottom = () => {
    log.scrollTop = log.scrollHeight;
    lookAtLog();
  };
  log.addEventListener('scroll', lookAtLog);
  unseenButton.addEventListener('click', logToBottom);
  // The strips, the cards, the window: whatever changes its box, before the next paint.
  new ResizeObserver(() => {
    if (following) logToBottom();
  }).observe(log);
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
  const hint = el('p', 'hint', 'Enter applies · ↑/↓ history · Esc leaves the console, then ? opens the help');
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

  side.append(bar, strips, exits, cards, fatal, logBox, form);

  let lastStrips = '';
  /** The clocks on the strips as drawn, each since when its aircraft has needed the player. */
  const stripClocks: StripClock[] = [];
  let lastCards = '';
  return {
    element: side,
    setPaused(paused) {
      pause.textContent = paused ? 'Resume (P)' : 'Pause (P)';
    },
    setSpeed(speed) {
      for (const { speed: s, button } of speedButtons) button.classList.toggle('on', s === speed);
    },
    setAuto(on) {
      auto.classList.toggle('on', on);
    },
    setStrips(bay, colors, tick) {
      // Redrawn only when something shown changes, so a scrolled bay stays where it is. The clocks
      // run in place: a redraw between a press and its release would lose the click.
      const key = JSON.stringify([bay, [...colors]]);
      if (key !== lastStrips) {
        lastStrips = key;
        stripClocks.length = 0;
        const group = (title: string, list: Strip[]) => [el('h2', '', `${title} (${list.length})`), ...list.map((s) => stripElement(s, colors.get(s.callsign), stripClocks))];
        strips.replaceChildren(...group('Departures', bay.departures), ...group('Arrivals', bay.arrivals));
      }
      for (const { element, sinceTick } of stripClocks) element.textContent = clock(tick - sinceTick);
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
      lookAtLog();
      for (const line of lines) {
        const item = el('li', line.kind);
        item.append(el('time', '', line.time), document.createTextNode(` ${line.kind === 'player' ? '› ' : ''}${line.text}`));
        log.append(item);
      }
      while (log.childElementCount > LOG_LIMIT) log.firstElementChild?.remove();
      unseen += lines.length;
      if (following) logToBottom();
      else showUnseen();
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
      for (const b of [pause, end, auto, ...speedButtons.map((x) => x.button)]) b.disabled = true;
      end.textContent = 'Session over';
    },
  };
}

interface StripClock {
  element: HTMLElement;
  sinceTick: number;
}

/**
 * One strip: callsign, type, where, flags and handoff; then the route as understood; then crossing and gate, if any;
 * then what it needs from the player, if anything, with its clock (added to `clocks`, for `setStrips` to run).
 */
function stripElement(s: Strip, color: string | undefined, clocks: StripClock[]): HTMLElement {
  const strip = el('div', `strip${color === undefined ? '' : ' selected'}${s.need === null ? '' : ' needs'}`);
  strip.dataset.callsign = s.callsign;
  strip.setAttribute('role', 'button');
  if (color !== undefined) strip.style.borderLeftColor = color;
  const head = el('p', 'head');
  head.append(el('b', '', s.callsign), document.createTextNode(` ${s.type} ${s.where}`));
  for (const tag of [...s.flags, ...(s.handoff === null ? [] : [s.handoff])]) head.append(el('span', 'tag', tag));
  strip.append(head, el('p', s.route === null ? 'route none' : 'route', s.route ?? 'no taxi given'));
  for (const line of [s.crossing, s.gate]) if (line !== null) strip.append(el('p', 'note', line));
  if (s.need !== null) {
    const need = el('p', 'need', s.need.text);
    const element = el('span', 'clock');
    need.append(element);
    strip.append(need);
    clocks.push({ element, sinceTick: s.need.sinceTick });
  }
  return strip;
}

/**
 * The radio log (3A.7, radio-log.ts): the frequency's transcript, a band under the map. Hidden by
 * default (PRD §5: the player listens rather than reads); `toggle` shows or hides it.
 */
export interface RadioLogView {
  element: HTMLElement;
  /** Shows it if hidden, else hides it; returns whether it's shown now. */
  toggle(): boolean;
  /**
   * Adds the entries not shown yet: the log only grows. With aircraft `selected` (3A.15), only
   * theirs show and the heading says so; a changed selection redraws the list from the start.
   */
  update(entries: readonly RadioLogEntry[], selected: readonly string[]): void;
}

export function buildRadioLog(): RadioLogView {
  const element = el('section', 'radio-log');
  element.hidden = true;
  element.setAttribute('aria-label', 'Radio log');
  const list = el('ol', '');
  const heading = el('h2', '', 'Radio log (L)');
  element.append(heading, list);
  /** How many of the session's entries have been considered (shown or filtered out). */
  let shown = 0;
  let filter = '';
  const toBottom = () => {
    list.scrollTop = list.scrollHeight;
  };
  return {
    element,
    toggle() {
      element.hidden = !element.hidden;
      if (!element.hidden) toBottom();
      return !element.hidden;
    },
    update(entries, selected) {
      const key = selected.join(',');
      const changed = key !== filter;
      if (!changed && entries.length === shown) return;
      if (entries.length < shown) throw new Error(`the radio log shrank from ${shown} entries to ${entries.length}`);
      const atBottom = changed || list.scrollTop + list.clientHeight >= list.scrollHeight - 4;
      if (changed) {
        filter = key;
        shown = 0;
        list.replaceChildren();
        const label = filterLabel(selected);
        heading.textContent = label === null ? 'Radio log (L)' : `Radio log (L) · ${label}`;
      }
      for (const e of filterLog(entries.slice(shown), selected)) list.append(radioLogItem(e));
      shown = entries.length;
      while (list.childElementCount > LOG_LIMIT) list.firstElementChild?.remove();
      if (atBottom) toBottom();
    },
  };
}

/** A pilot's line, "4:12 SAS812: Kennedy Ground, …"; the player's, "4:20 YOU: SAS812 taxi …", with what was heard under it for voice. */
function radioLogItem(e: RadioLogEntry): HTMLElement {
  const item = el('li', e.kind);
  if (e.kind === 'pilot') {
    item.append(el('time', '', e.time), document.createTextNode(` ${e.callsign ?? 'Station'}: ${e.text}`));
    return item;
  }
  item.append(el('time', '', e.time), document.createTextNode(` YOU: ${e.said}`));
  if (e.heard !== undefined) item.append(el('span', 'heard', `heard: ${e.heard === NOTHING_HEARD ? e.heard : `“${e.heard}”`}`));
  return item;
}

/**
 * The status bar across the top (3A.6; PRD §5 layout C): the time of day (with "PAUSED") and the time elapsed (3B.1), the runway
 * configuration, tower's pending crossing requests and the counts. ATIS (3C.1) and notices (3B.5)
 * come later.
 */
export interface StatusBarView {
  element: HTMLElement;
  /** `speed`: what there is to say of the speed (status-bar.ts `speedText`), empty for nothing. `auto`: the Auto speed is on, whose words need more room. */
  set(bar: StatusBar, paused: boolean, speed: string, auto: boolean): void;
}

export function buildStatusBar(onAtis: () => void): StatusBarView {
  const element = el('header', 'status');
  const atis = el('button', 'atis');
  atis.title = 'The current ATIS: click for the readout';
  atis.addEventListener('click', () => onAtis());
  const clock = el('span', 'clock');
  const elapsed = el('span', 'elapsed');
  elapsed.title = 'Time elapsed';
  const speed = el('span', 'speed-cue');
  speed.title = "The speed the game is running at, when it isn't the speed picked";
  const config = el('span', 'config');
  const tower = el('span', 'tower');
  const notice = el('span', 'notice');
  const out = el('span', 'out');
  out.title = 'Departures out of their gates, against the most ramp lets be out; orange while it holds departures at their gates';
  const counts = el('span', 'counts');
  element.append(atis, clock, elapsed, speed, config, notice, tower, out, counts);
  return {
    element,
    set(bar, paused, speedText, auto) {
      atis.hidden = bar.atis === null;
      atis.textContent = bar.atis;
      clock.textContent = paused ? `${bar.clock} · PAUSED` : bar.clock;
      clock.classList.toggle('paused', paused);
      elapsed.textContent = bar.elapsed;
      speed.textContent = speedText;
      speed.classList.toggle('auto', auto);
      config.textContent = bar.config;
      tower.textContent = bar.tower;
      notice.textContent = bar.notice;
      notice.hidden = bar.notice === '';
      out.textContent = bar.out.text;
      out.classList.toggle('holding', bar.out.holding);
      counts.textContent = bar.counts;
    },
  };
}

/** The help screen (3A.15): an overlay over the page, opened by ? or the button, closed by Esc, the button or a click outside it. */
export interface HelpView {
  element: HTMLElement;
  /** Shows it if hidden, else hides it. */
  toggle(): void;
  isOpen(): boolean;
}

/** What the help screen says: the airport's facts and the colour key (from the old bottom-left pane), then the keys and commands (from the console's hint). */
export interface HelpContent {
  airport: string;
  configuration: string;
  colors: ReadonlyArray<{ color: string; text: string }>;
  /** Whether the session has ATIS (only with pilots' mistakes, 3C.2); without, nothing about it. */
  atis: boolean;
}

/** What the help says of ATIS, under "A wrong readback". */
const ATIS_HELP = 'An old ATIS letter at check-in: “information Victor is current”, or atis V';

/** Short lists, grouped (Q: the console's paragraph was too hard to read). */
const HELP_GROUPS: ReadonlyArray<{ title: string; lines: readonly string[] }> = [
  {
    title: 'Console',
    lines: ['Enter applies the command', '↑ / ↓ recall earlier commands', 'Esc leaves the console; Enter comes back to it', 'Space talks (push-to-talk), with voice on'],
  },
  {
    title: 'Map',
    lines: ['Click an aircraft to select it; Shift-click adds or removes one', 'Drag to pan, wheel to zoom', 'Click nothing, or Esc, to deselect', 'The radio log shows only the selected aircraft'],
  },
  {
    title: 'Drawing a route',
    lines: ['Click along taxiways', 'Option-click marks a hold-short or a crossing', 'Enter or right-click sends it', 'Backspace undoes the last leg', 'Esc drops it'],
  },
  {
    title: 'A wrong readback',
    lines: [
      'Pilots do what they read back: correct them before they get there',
      'Say “negative, …”, or type neg: neg via A F Z · neg turn L:B · neg hs B',
      'Or give the whole taxi again',
      ATIS_HELP,
    ],
  },
  {
    title: 'Keys (for the selected aircraft)',
    lines: ['R asks tower for the selected aircraft\'s runway crossings', 'T calls a tug; T again, before it comes, calls it off', 'H hold · C continue · M monitor the next facility', 'P pauses · 1, 2, 4, 8 set the speed', 'L shows the radio log · ? shows this help'],
  },
];

export function buildHelp(content: HelpContent, onClose: () => void): HelpView {
  const element = el('div', 'help-screen');
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Help');
  const card = el('div', 'help-card');
  const close = el('button', 'help-close', 'Close (Esc)');
  close.addEventListener('click', () => onClose());
  // A click on the backdrop, outside the card, closes it too.
  element.addEventListener('click', (ev) => {
    if (ev.target === element) onClose();
  });
  card.append(close, el('h1', '', 'Help'), el('p', 'help-airport', `${content.airport} · ${content.configuration}`));
  const groups = el('div', 'help-groups');
  for (const group of HELP_GROUPS) {
    const section = el('section', '');
    const list = el('ul', '');
    for (const line of group.lines) if (line !== ATIS_HELP || content.atis) list.append(el('li', '', line));
    section.append(el('h2', '', group.title), list);
    groups.append(section);
  }
  const colors = el('section', '');
  const colorList = el('ul', 'help-colors');
  for (const { color, text } of content.colors) {
    const item = el('li', '');
    const swatch = el('span', 'swatch');
    swatch.style.background = color;
    item.append(swatch, document.createTextNode(text));
    colorList.append(item);
  }
  colors.append(el('h2', '', 'Colors'), colorList);
  groups.append(colors);
  card.append(groups);
  element.append(card);
  return {
    element,
    toggle() {
      element.hidden = !element.hidden;
    },
    isOpen: () => !element.hidden,
  };
}

/** The ATIS readout (3C.1): an overlay built like the help screen, opened by the status bar's letter, closed by Esc, its button or a click outside it. */
export interface AtisView {
  element: HTMLElement;
  /** Fills it from the current readout and shows it. */
  open(readout: AtisReadout): void;
  close(): void;
  isOpen(): boolean;
}

export function buildAtis(): AtisView {
  const element = el('div', 'help-screen atis-screen');
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'ATIS');
  const card = el('div', 'help-card');
  const close = (): void => {
    element.hidden = true;
  };
  const closeButton = el('button', 'help-close', 'Close (Esc)');
  closeButton.addEventListener('click', close);
  element.addEventListener('click', (ev) => {
    if (ev.target === element) close();
  });
  element.append(card);
  return {
    element,
    open(readout) {
      const list = el('dl', 'atis-lines');
      for (const { label, value } of readout.lines) list.append(el('dt', '', label), el('dd', '', value));
      card.replaceChildren(closeButton, el('h1', '', readout.heading), list, el('p', 'atis-closing', readout.closing));
      element.hidden = false;
    },
    close,
    isOpen: () => !element.hidden,
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
