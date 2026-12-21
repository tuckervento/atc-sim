// The web app's entry (PLAN 1.7, 1.13): the airport map chosen by `?airport=<ID>`, with the sim
// running on it in real time from `?seed=<n>` (default 1). Wiring only: the session (game/
// session.ts) runs the sim, the map draws it, the status bar (game/ui.ts) holds the clock and the
// counts, the side panel the flight strips, the cards, the log and the dev console, and the radio
// log (3A.7) the frequency's transcript, under the map when L shows it.
//
// Voice (Phase 2 PLAN, 2.5) in dev: the local server, with the dev switches (?interp, ?radiofx,
// ?pausecap), and with no server running the game plays as it does without voice. In the production
// build (hosted-voice PLAN, Task 7) voice is offered only when `VITE_VOICE_SERVER_URL` was set at
// build time: the setup screen then asks for the voice password, and a player who gives one gets
// voice from the hosted server with the defaults. Without that URL, or without a password, the
// built page never loads game/voice-setup.ts or reaches for a server. Without voice the radio is
// silent (game/silent-radio.ts, 3A.7, Q): pilots still speak, as text in the radio log.

import { configurationIdOf, withConfiguration } from '../airport/graph.ts';
import { AirportLoadError } from '../airport/load.ts';
import type { Airport } from '../airport/types.ts';
import { withCallsign } from './game/console.ts';
import { scoreCounters } from './game/counters.ts';
import { formatSimTime, type LogDetail, type LogLine } from './game/event-log.ts';
import { frameWork, type FrameState } from './game/frame.ts';
import { hotkeyFor } from './game/hotkeys.ts';
import { parseInterpParam, parseLogParam, parseMissesParam, parseOutParam, parsePauseCapParam, parseRadioFxParam, parseSetupParams, setupSearch, type Setup } from './game/params.ts';
import { showSetup } from './game/setup.ts';
import { loadPassword, savePassword } from './game/voice-password.ts';
import { cardsOf, exitPrioritiesText } from './game/card.ts';
import { draftShape, extendTo, nearestNode, sendText, startDraft, toggleMarkAt, undo, type Draft } from './game/route-draw.ts';
import { mapClick } from './game/map-click.ts';
import { clear, click, colorsOf, emptySelection, primary, prune, type Selection } from './game/selection.ts';
import { typedRow } from './game/radio-log.ts';
import { reportSoFar, sessionReport, type Report } from './game/report.ts';
import { METER_PER_END, type OutPerEnd } from '../sim/metering.ts';
import type { MissedWindows } from '../sim/release.ts';
import { advance, callTug, createSession, drawnAircraft, endByPlayer, requestCrossing, sessionOutcome, startupLines, submit, toggleAuto, type Session, type SessionRadio, type SubmitResult } from './game/session.ts';
import { createSilentRadio } from './game/silent-radio.ts';
import { atisReadout } from './game/atis.ts';
import { speedText, statusBar } from './game/status-bar.ts';
import { stripsOf } from './game/strips.ts';
import { buildAtis, buildHelp, buildRadioLog, buildSidePanel, buildStatusBar, type HelpContent, type SidePanel, type StatusBarView } from './game/ui.ts';
import type { VoiceStart } from './game/voice-setup.ts';
import { AIRPORT_IDS, loadMapAirport, parseAirportParam } from './map/airports.ts';
import { mountMap, type MapHandle } from './map/map-view.ts';
import { buildScene } from './map/scene.ts';
import { DELAYED_COLOR, RUNWAY_USE_COLOR } from './map/style.ts';
import { committedExits, entrancesFor, gatesFor, getAircraft, occupiedSegments, routeStartOf, TICK_HZ, trackAhead } from '../sim/sim.ts';
import type { Clock } from '../voice/radio.ts';

/** A click within this of a taxi-graph node extends a route being drawn (3A.2), px. */
const SNAP_PX = 12;

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('index.html is missing the #app element');
const root = app;

async function start(): Promise<void> {
  const chosen = parseAirportParam(window.location.search, AIRPORT_IDS);
  if (!chosen.ok) {
    showError(chosen.message, []);
    return;
  }
  let airport: Airport;
  try {
    airport = await loadMapAirport(chosen.id);
  } catch (e) {
    if (e instanceof AirportLoadError) showError(`${chosen.id} could not be loaded.`, e.issues);
    else showError(`${chosen.id} could not be loaded: ${e instanceof Error ? e.message : String(e)}`, []);
    throw e;
  }
  document.title = `${airport.id} — ATC Ground`;
  // The setup (3A.4): from the URL; with no seed there, the setup screen first. Start writes the
  // choice into the URL, so a reload replays the session.
  const params = parseSetupParams(window.location.search, airport);
  if (!params.ok) {
    showError(params.message, []);
    return;
  }
  let setup: Setup = params.setup;
  // The hosted voice server's address: production only, and only when the build was given one.
  const hostedUrl = import.meta.env.DEV ? '' : (import.meta.env.VITE_VOICE_SERVER_URL ?? '');
  /** The voice password: typed on the setup screen, or stored by an earlier visit when a reload skips it. '' plays typed. */
  let voicePassword = '';
  if (!params.skip) {
    const chosen = await showSetup(root, airport, setup, hostedUrl === '' ? null : { initial: loadPassword() ?? '' });
    setup = chosen.setup;
    if (hostedUrl !== '') {
      voicePassword = chosen.voicePassword.trim();
      savePassword(voicePassword);
    }
    // The URL's other parameters (dev switches) stay, so a reload replays the same session.
    window.history.replaceState(null, '', setupSearch(airport.id, setup, window.location.search));
  } else if (hostedUrl !== '') {
    voicePassword = loadPassword() ?? '';
  }
  // Every reader of the airport's configuration (session, map, tower, voice) follows the choice.
  if (setup.config !== undefined) airport = withConfiguration(airport, setup.config);
  let voice: VoiceStart | null = null;
  let misses: MissedWindows = 'strict';
  let outPerEnd: OutPerEnd = METER_PER_END;
  let logDetail: LogDetail = 'full';
  if (import.meta.env.DEV) {
    // Dev only (3B.11): what a missed release window costs; strict unless ?misses=late or short.
    const missesParam = parseMissesParam(window.location.search);
    if (!missesParam.ok) {
      showError(missesParam.message, []);
      return;
    }
    misses = missesParam.misses;
    // Dev only (playtest-2026-12-20 4): departures out for each departing runway before ramp holds the rest; 5 unless ?out=8 or 10.
    const outParam = parseOutParam(window.location.search);
    if (!outParam.ok) {
      showError(outParam.message, []);
      return;
    }
    outPerEnd = outParam.outPerEnd;
    // Dev only (3A.25): how much the event log says; everything unless ?log=quiet.
    const logParam = parseLogParam(window.location.search);
    if (!logParam.ok) {
      showError(logParam.message, []);
      return;
    }
    logDetail = logParam.log;
    // Dev only (2.10): which interpreter reads spoken transmissions; terse unless ?interp=json.
    const interp = parseInterpParam(window.location.search);
    if (!interp.ok) {
      showError(interp.message, []);
      return;
    }
    // Dev only (radio-fx R.4): the radio chain on the radio's lines; on unless ?radiofx=off (Q, R.5).
    const radioFx = parseRadioFxParam(window.location.search);
    if (!radioFx.ok) {
      showError(radioFx.message, []);
      return;
    }
    // Dev only (3D.2): pauses inside a line shortened to ?pausecap=<ms>, 150 unless set; ?pausecap=off leaves them.
    const pauseCap = parsePauseCapParam(window.location.search);
    if (!pauseCap.ok) {
      showError(pauseCap.message, []);
      return;
    }
    const voiceSetup = await import('./game/voice-setup.ts');
    voice = await voiceSetup.startVoice(airport, setup.seed, interp.interp, radioFx.radioFx, pauseCap.pauseCapMs, { url: voiceSetup.VOICE_SERVER_URL, password: null });
  } else if (hostedUrl !== '' && voicePassword !== '') {
    // The hosted build has no switches: the terse interpreter and the radio sound, with the pause cap's
    // default, which is whatever ?pausecap= defaults to in dev (params.ts), so production follows Q's choice.
    const pauseCap = parsePauseCapParam('');
    if (!pauseCap.ok) throw new Error(pauseCap.message);
    voice = await (await import('./game/voice-setup.ts')).startVoice(airport, setup.seed, 'terse', 'on', pauseCap.pauseCapMs, { url: hostedUrl, password: voicePassword });
  }
  try {
    play(airport, setup, voice, misses, outPerEnd, logDetail);
  } catch (e) {
    // A session that can't start says why, instead of leaving the page blank (3A.4).
    showError(`${airport.id} could not start: ${e instanceof Error ? e.message : String(e)}`, []);
    throw e;
  }
}

function play(airport: Airport, setup: Setup, voice: VoiceStart | null, misses: MissedWindows, outPerEnd: OutPerEnd, logDetail: LogDetail): void {
  const seed = setup.seed;
  /** Voice, when on: its radio, and what only voice has (the mic, the session log, its problems). */
  const radio = voice?.on ? voice.voice : null;
  /** The radio in use: voice's, or without voice the silent radio (3A.7, Q): the same pilots on the same frequency, no audio. */
  const air: { speaker: SessionRadio; pause(): void; resume(): void } =
    radio !== null ? { speaker: radio.radio, pause: () => radio.pause(), resume: () => radio.resume() } : createSilentRadio(airport, seed, browserClock);
  const session = createSession(airport, {
    seed,
    level: setup.level,
    errors: setup.errors,
    groundStops: setup.groundStops,
    autoHandoffs: setup.autoHandoffs,
    missedWindows: misses,
    outPerEnd,
    logDetail,
    startAtFirstCall: true,
    counters: scoreCounters(),
    radio: air.speaker,
  });
  let selection: Selection = emptySelection;
  /** The route being drawn with the mouse for the primary selected aircraft (3A.2), or null. */
  let draft: Draft | null = null;

  const mapBox = document.createElement('div');
  mapBox.className = 'map';
  const panel: SidePanel = buildSidePanel(`${airport.id} · seed ${seed}`, {
    onSubmit(text) {
      const result = submit(session, text);
      if (!result.ok) return result.error;
      logTypedRow(text, result);
      panel.appendLines(result.lines);
      panel.setExitPriorities(exitPrioritiesText(session.sim));
      refreshStrips();
      const lead = primary(selection);
      panel.setInput(lead ? withCallsign('', lead) : '');
      return null;
    },
    onTogglePause: () => togglePause(),
    onSpeed: (speed) => setSpeed(speed),
    onToggleAuto: () => switchAuto(),
    onEnd: () => {
      endByPlayer(session);
      air.pause();
      showEnd();
    },
    onPickStrip: (callsign, shift) => select(click(selection, callsign, shift)),
    onToggleRadioLog: () => toggleRadioLog(),
    onToggleHelp: () => help.toggle(),
  });
  const status: StatusBarView = buildStatusBar(() => atis.open(atisReadout(session)));
  const radioLog = buildRadioLog();
  const help = buildHelp(helpContent(airport, session), () => help.toggle());
  const atis = buildAtis();
  const corner = mapCorner(airport, () => map.fit(), () => minimizeSoFar(false));
  root.replaceChildren(status.element, mapBox, corner.element, panel.element, radioLog.element, help.element, atis.element);
  const map: MapHandle = mountMap(mapBox, buildScene(airport), drawnAircraft(session), {
    onPick: (callsign, clicked) => pick(callsign, clicked),
    // While a route is drawn, only an aircraft on ground's frequency, by its body, takes a click:
    // the playtest's clicks at a ramp entrance hit the ramp's aircraft waiting there, or their
    // data blocks, which took the selection and dropped the route.
    pickable: (callsign, on) => draft === null || (on === 'footprint' && session.sim.world.aircraft.some((a) => a.callsign === callsign && a.controller === 'ground')),
    onSecondary: () => {
      if (draft === null) return false;
      sendDraft();
      return true;
    },
  });
  panel.setSpeed(session.controls.speed);
  panel.setAuto(session.auto);
  panel.appendLines(startupLines(session));
  panel.appendLines(session.openingLines);
  if (voice !== null) panel.appendLines([infoLine(session, voice.on ? voice.voice.status : `Voice off: ${voice.reason}`)]);
  radio?.onProblem((message) => panel.appendLines([infoLine(session, `Voice: ${message}`)]));
  const talk = radio?.attach(session, (lines) => panel.appendLines(lines)) ?? null;
  radioLog.update(session.radioLog, []);

  /** L or the button (3A.7): the radio log shown or hidden; shown, the map gives it its bottom. */
  function toggleRadioLog(): void {
    root.classList.toggle('radio-open', radioLog.toggle());
  }

  /** A typed, drawn or key transmission on ground's frequency: its session-log row, with voice on (3A.7). */
  function logTypedRow(text: string, result: Extract<SubmitResult, { ok: true }>): void {
    if (radio === null || result.command.type !== 'transmission') return;
    radio.logRow(typedRow(text.trim(), result.command.callsign, result.events, session.logContext));
  }

  /** Takes a new selection: the map, the gates and the console follow it (the console, its primary). */
  function select(next: Selection, prefill = true): void {
    selection = next;
    // A route being drawn is for the primary aircraft: another primary, or none, drops it.
    if (draft !== null && primary(next) !== draft.callsign) setDraft(null);
    map.setSelected(colorsOf(next));
    // The radio log follows the selection (3A.15), at once rather than at the next frame.
    radioLog.update(session.radioLog, next.map((s) => s.callsign));
    highlightGates();
    refreshCards();
    refreshStrips();
    const lead = primary(next);
    // Not for an aircraft that left: that is no click, and the console may hold a half-typed line.
    if (prefill && lead !== null) panel.setInput(withCallsign(panel.getInput(), lead));
  }

  /** The gates the primary selected arrival can be given (Q, BACKLOG: from any entrance serving its terminal). */
  let gatesShownAt = 0;
  /** The session's `changes` they were worked out at: the same gates until it moves on, so paused they ask for no redraw. */
  let gatesShownFor = -1;
  function highlightGates(): void {
    gatesShownAt = performance.now();
    gatesShownFor = session.changes;
    const lead = primary(selection);
    map.setHighlightedGates(lead === null ? [] : gatesFor(session.sim, lead));
    // Its ramp entrances, open or not (P.7): where to route it, before it gets there.
    map.setHighlightedEntrances(lead === null ? [] : entrancesFor(session.sim, lead).map((e) => ({ id: e.id, open: e.gates.length > 0 })));
  }

  /** The selected aircraft's cards (card.ts), redrawn about once a second like the gates. */
  let cardsShownAt = 0;
  function refreshCards(): void {
    cardsShownAt = performance.now();
    panel.setCards(cardsOf(session.sim, selection));
  }

  /** The flight strips (3A.6), redrawn about twice a second and at once after a command or a new selection. */
  let stripsShownAt = 0;
  function refreshStrips(): void {
    stripsShownAt = performance.now();
    panel.setStrips(stripsOf(session), colorsOf(selection), session.sim.world.tick);
  }

  /**
   * A click on the map (3A.2). On an aircraft, or with Shift: selection, as before. Elsewhere, with
   * a primary aircraft on ground's frequency, near a taxi-graph node: the route being drawn for it
   * goes on to that node (Option-click: marks that node instead). Anywhere else: deselect, but a
   * route being drawn is kept and the log says why (3A.12). The decision is map-click.ts's.
   */
  function pick(callsign: string | null, clicked: { shift: boolean; alt: boolean; world: [number, number]; view: { scale: number } }): void {
    const lead = primary(selection);
    const index = session.sim.index;
    const leader = lead === null ? null : getAircraft(session.sim, lead);
    const action = mapClick({
      selection,
      drawing: draft !== null,
      // Or tower's at the front of its line, which a taxi takes back (3B.3).
      primaryOnGround: leader !== null && (leader.controller === 'ground' || leader.recallable),
      callsign,
      shift: clicked.shift,
      alt: clicked.alt,
      snap: () => nearestNode(index, clicked.world, SNAP_PX / clicked.view.scale),
    });
    switch (action.kind) {
      case 'select':
        select(action.selection);
        return;
      case 'none':
        return;
      case 'missed':
        panel.appendLines([infoLine(session, `${lead}: ${action.message}`)]);
        return;
      case 'mark':
        if (draft !== null) setDraft(toggleMarkAt(index, draft, action.node));
        return;
      case 'extend': {
        if (lead === null) throw new Error('extend with no primary');
        const next = extendTo(index, draft ?? startDraft(lead, routeStartOf(session.sim, lead)), action.node);
        if (next === null) panel.appendLines([infoLine(session, `${lead}: no way along open taxiways from the drawn route's end to there`)]);
        else setDraft(next);
        return;
      }
      default:
        return action satisfies never;
    }
  }

  function setDraft(next: Draft | null): void {
    draft = next;
    const color = next === null ? undefined : colorsOf(selection).get(next.callsign);
    map.setDraft(next === null || color === undefined ? null : { ...draftShape(session.sim.index, next), color });
  }

  /** Enter or right-click while drawing: the route as the clearance that follows it, through the console's path. */
  function sendDraft(): void {
    if (draft === null) return;
    const sent = sendText(session.sim.index, draft, routeStartOf(session.sim, draft.callsign));
    if (!sent.ok) {
      panel.appendLines([infoLine(session, `${draft.callsign}: route not sent: ${sent.reason}`)]);
      setDraft({ ...draft, failAt: sent.at });
      return;
    }
    if (transmitText(sent.text)) setDraft(null);
  }

  /** A command from the map or a key, as its console text: applied and logged as typed commands are. True if it parsed. */
  function transmitText(text: string): boolean {
    const result = submit(session, text);
    if (!result.ok) {
      panel.appendLines([infoLine(session, `"${text}": ${result.error.message}`)]);
      return false;
    }
    logTypedRow(text, result);
    panel.appendLines(result.lines);
    refreshStrips();
    return true;
  }

  /** The session's end (3A.5), the player's or the sim's: the report over the map, once; the controls go inactive. */
  let reported = false;
  function showEnd(): void {
    if (reported) return;
    const report = sessionReport(session);
    if (report === null) return;
    reported = true;
    panel.setEnded();
    refreshStatus(session, status, panel);
    refreshSoFar();
    mapBox.append(endCard(report, airport.id));
    if (sessionOutcome(session)?.by === 'player') panel.appendLines([infoLine(session, `${report.title}: you ended it.`)]);
    radio?.logRow({ kind: 'report', title: report.title, ended: report.ended, rows: report.rows });
  }

  /**
   * The report so far (playtest-2026-12-20 7), while paused: a card over the map or, minimized, a
   * button in the map's corner. The next pause shows whichever the player left.
   */
  let soFarMinimized = false;
  let soFar: { card: HTMLElement; report: string } | null = null;
  /** The session's `changes` it was worked out at: a command while paused can change it (a tug called). */
  let soFarFor = -1;
  function refreshSoFar(): void {
    soFarFor = session.changes;
    const report = session.controls.paused ? reportSoFar(session) : null;
    corner.offerReport(report !== null && soFarMinimized);
    const shown = report === null || soFarMinimized ? null : report;
    // The same report keeps its card, and the rows the player has opened in it.
    const text = JSON.stringify(shown);
    if (soFar?.report === text) return;
    soFar?.card.remove();
    soFar = null;
    if (shown === null) return;
    const minimize = el('button', '', 'Minimize');
    minimize.addEventListener('click', () => minimizeSoFar(true));
    const card = reportCard(shown, [minimize]);
    card.classList.add('so-far');
    mapBox.append(card);
    soFar = { card, report: text };
  }

  function minimizeSoFar(minimized: boolean): void {
    soFarMinimized = minimized;
    refreshSoFar();
  }

  function togglePause(): void {
    setPaused(!session.controls.paused);
  }

  /** The game and the radio stopped or going again, together. Nothing once the session's over. */
  function setPaused(paused: boolean): void {
    if (sessionOutcome(session) !== null || session.controls.paused === paused) return;
    session.controls.paused = paused;
    if (paused) air.pause();
    else air.resume();
    refreshStatus(session, status, panel);
    refreshSoFar();
  }

  /**
   * A hidden page gets no animation frames, so the sim stops, while the radio's timers would run on:
   * it pauses both, and the player resumes when they're back (review-fixes 1.4). Hidden is the
   * browser's word: another tab, a minimised window, or (Chrome) a window wholly covered.
   */
  function pauseIfHidden(): void {
    if (document.hidden) setPaused(true);
  }

  /** The speed buttons and the 1, 2, 4, 8 keys (P.17, 3A.26). */
  function setSpeed(speed: number): void {
    session.controls.speed = speed;
    panel.setSpeed(speed);
  }

  /** The Auto speed on or off (3A.26): its button and A. */
  function switchAuto(): void {
    toggleAuto(session);
    panel.setAuto(session.auto);
    refreshStatus(session, status, panel);
  }

  window.addEventListener('keydown', (ev) => {
    const target = ev.target;
    const inTextField = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    const key = hotkeyFor({ key: ev.key, inTextField, ctrl: ev.ctrlKey, meta: ev.metaKey, alt: ev.altKey, repeat: ev.repeat, drawing: draft !== null, helpOpen: help.isOpen() || atis.isOpen() });
    if (key === null) return;
    ev.preventDefault();
    // Esc (or ?) closes the ATIS readout, if it's up, before it does anything else.
    if (key === 'toggle-help') atis.isOpen() ? atis.close() : help.toggle();
    else if (key === 'toggle-pause') togglePause();
    else if (key === 'deselect') select(clear(selection));
    else if (key === 'focus-console') panel.focusInput();
    else if (key === 'request-crossing') {
      // Every selected aircraft, together (crossings 4), in the order selected.
      if (selection.length > 0) panel.appendLines(requestCrossing(session, ...selection.map((s) => s.callsign)));
      refreshStrips();
    } else if (key === 'tow') {
      const lead = primary(selection);
      if (lead) panel.appendLines(callTug(session, lead));
      refreshStrips();
    } else if (key === 'push-to-talk') talk?.keyDown();
    else if (key === 'speed-1') setSpeed(1);
    else if (key === 'speed-2') setSpeed(2);
    else if (key === 'speed-4') setSpeed(4);
    else if (key === 'speed-8') setSpeed(8);
    else if (key === 'toggle-auto') switchAuto();
    else if (key === 'send-route') sendDraft();
    else if (key === 'cancel-route') setDraft(null);
    else if (key === 'undo-leg') setDraft(draft === null ? null : undo(draft));
    else if (key === 'toggle-radio-log') toggleRadioLog();
    else if (key === 'hold-position' || key === 'continue' || key === 'monitor') {
      const lead = primary(selection);
      if (lead === null) return;
      const said = key === 'hold-position' ? 'hold' : key === 'continue' ? 'continue' : `monitor ${getAircraft(session.sim, lead).role === 'departure' ? 'tower' : 'ramp'}`;
      transmitText(`${lead} ${said}`);
    } else key satisfies never;
  });
  // Push-to-talk ends on Space's release, or when the page loses focus mid-hold.
  window.addEventListener('keyup', (ev) => {
    if (ev.key !== ' ' || talk === null || !talk.isTalking) return;
    ev.preventDefault();
    talk.keyUp();
  });
  window.addEventListener('blur', () => talk?.cancel());
  document.addEventListener('visibilitychange', pauseIfHidden);
  // Loaded in a background tab (a URL with a seed skips the setup screen): hidden from the start.
  pauseIfHidden();

  let last: number | null = null;
  /** What the last frame drew (frame.ts). */
  let drawn: FrameState | null = null;
  let overlayErrorShown = false;
  const frame = (now: number) => {
    // The first frame has no previous one; rAF timestamps can also sit a hair before the last.
    const dtS = last === null ? 0 : Math.max(0, (now - last) / 1000);
    last = now;
    try {
      panel.appendLines(advance(session, dtS));
    } catch (e) {
      // A sim bug: stop the clock, say so, and keep the page as it was for a look.
      const message = e instanceof Error ? e.message : String(e);
      panel.showFatal(`The sim stopped on an error: ${message}`);
      throw e;
    }
    const state: FrameState = { changes: session.changes, alpha: session.alpha, selection };
    const work = frameWork(drawn, state);
    drawn = state;
    const aircraft = drawnAircraft(session);
    if (work.aircraft) map.setAircraft(aircraft);
    // The overlays (selection, gates and entrances, cards, exits, occupied segments, paths): an
    // error in one says so in the panel and the console, and the sim and the map run on (Q's
    // freeze, 2026-11-23: a card error outside the try above stopped the whole loop, silently).
    try {
      const pruned = prune(selection, new Set(aircraft.map((a) => a.callsign)));
      if (pruned !== selection) select(pruned, false);
      // Gates come and go as aircraft park and leave: kept up to date about once a second.
      if (primary(selection) !== null && session.changes !== gatesShownFor && now - gatesShownAt >= 1000) highlightGates();
      if (primary(selection) !== null && now - cardsShownAt >= 1000) refreshCards();
      if (now - stripsShownAt >= 500) refreshStrips();
      radioLog.update(session.radioLog, selection.map((s) => s.callsign));
      if (work.overlays) {
        map.setCommittedExits(committedExits(session.sim));
        map.setOccupiedSegments(occupiedSegments(session.sim));
        map.setSelectedPaths([...colorsOf(selection)].map(([callsign, color]) => ({ line: trackAhead(session.sim, callsign), color })));
      }
    } catch (e) {
      if (!overlayErrorShown) {
        overlayErrorShown = true;
        const message = e instanceof Error ? e.message : String(e);
        panel.showFatal(`A display error (the sim runs on; reload to clear): ${message}`);
        console.error(e);
      }
    }
    // Pausing, Auto and the end refresh it themselves.
    if (work.overlays) refreshStatus(session, status, panel);
    if (session.controls.paused && session.changes !== soFarFor) refreshSoFar();
    // A collision ends it (the sim keeps drawing; the score has frozen): the report.
    if (!reported && sessionOutcome(session) !== null) showEnd();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** The end-of-session report (3A.5) as a card over the map, with New session and Close. */
function endCard(report: Report, airportId: string): HTMLElement {
  const again = el('a', 'button', 'New session');
  again.setAttribute('href', `?airport=${encodeURIComponent(airportId)}`);
  const close = el('button', '', 'Close');
  const card = reportCard(report, [again, close]);
  close.addEventListener('click', () => card.remove());
  return card;
}

/** A report (report.ts) as a card: its title, how it ended, the rows, then `actions`. */
function reportCard(report: Report, actions: HTMLElement[]): HTMLElement {
  const card = el('section', 'report');
  card.setAttribute('role', 'dialog');
  card.append(el('h2', '', report.title), ...report.ended.map((line) => el('p', '', line)));
  const table = el('table', '');
  const head = el('tr', '');
  head.append(el('th', '', ''), el('th', '', 'Total'), el('th', '', 'Average /h'), el('th', '', 'Peak 15 min /h'));
  table.append(head);
  const rate = (n: number | null) => (n === null ? '—' : n.toFixed(1));
  for (const row of report.rows) {
    const tr = el('tr', '');
    // A row with details opens to list them (3A.16), closed to start so the summary stays short.
    const name = el('th', '');
    if (row.details === undefined) name.append(row.label);
    else {
      const open = el('details', '');
      open.append(el('summary', '', row.label), ...row.details.map((line) => el('div', 'detail', line)));
      name.append(open);
    }
    if ('value' in row) {
      const value = el('td', '', row.value);
      value.colSpan = 3;
      tr.append(name, value);
    } else {
      tr.append(name, el('td', '', String(row.total)), el('td', '', rate(row.perHour)), el('td', '', rate(row.peakPerHour)));
    }
    table.append(tr);
  }
  const buttons = el('p', 'buttons');
  buttons.append(...actions);
  card.append(table, buttons);
  return card;
}

/** The page's clock for the silent radio (3A.7): as voice-setup.ts's. */
const browserClock: Clock = {
  now: () => performance.now(),
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  clearTimer: (id) => window.clearTimeout(id as number),
};

/** A line of the app's own news for the log, at the sim's time now. */
function infoLine(session: Session, text: string): LogLine {
  const tick = session.sim.world.tick;
  return { tick, time: formatSimTime(tick / TICK_HZ), kind: 'info', callsign: null, text };
}

/** The status bar (clock, configuration, tower's requests, counts) and the pause button's label. */
function refreshStatus(session: Session, status: StatusBarView, panel: SidePanel): void {
  // While paused, "PAUSED" says why nothing moves.
  status.set(statusBar(session), session.controls.paused, speedText(session), session.auto);
  panel.setPaused(session.controls.paused);
}

/** What the help screen shows of the airport (3A.15): its name and configuration, and the colour key the bottom-left pane used to hold. */
function helpContent(airport: Airport, session: Session): HelpContent {
  const configId = configurationIdOf(airport);
  const config = airport.configurations.find((c) => c.id === configId);
  return {
    airport: `${airport.id} · ${airport.name}`,
    configuration: config ? config.name : 'No runway configuration in the data',
    colors: [
      { color: RUNWAY_USE_COLOR.departures, text: 'Departure (runway and aircraft)' },
      { color: RUNWAY_USE_COLOR.arrivals, text: 'Arrival (runway and aircraft)' },
      { color: DELAYED_COLOR, text: "Can't go yet (release, ground stop, no gate); pads and penalty box" },
    ],
    atis: session.sim.world.atis !== null,
  };
}

interface MapCorner {
  element: HTMLElement;
  /** Shows or hides "Report so far" (playtest-2026-12-20 7). */
  offerReport(offered: boolean): void;
}

/** Bottom-left of the map: "Fit airport", "Report so far" while that's minimized, and the data's attribution, which stays on the map at all times (the OpenStreetMap licence). */
function mapCorner(airport: Airport, onFit: () => void, onReport: () => void): MapCorner {
  const box = el('aside', 'legend');
  const fit = el('button', '', 'Fit airport');
  fit.addEventListener('click', onFit);
  const report = el('button', '', 'Report so far');
  report.hidden = true;
  report.addEventListener('click', onReport);
  const buttons = el('div', 'buttons');
  buttons.append(fit, report);
  box.append(buttons);
  if (airport.source?.license) box.append(el('p', 'license', airport.source.license));
  return {
    element: box,
    offerReport(offered) {
      report.hidden = !offered;
    },
  };
}

function showError(message: string, issues: string[]): void {
  const page = el('main', 'error');
  page.append(el('h1', '', 'Can’t show the map'));
  page.append(el('p', 'message', message));
  if (issues.length > 0) {
    const list = el('ul', 'issues');
    for (const issue of issues) list.append(el('li', '', issue));
    page.append(list);
  }
  const links = el('p', '', 'Open: ');
  AIRPORT_IDS.forEach((id, i) => {
    const a = el('a', '', id);
    a.setAttribute('href', `?airport=${encodeURIComponent(id)}`);
    links.append(...(i > 0 ? [document.createTextNode(' · '), a] : [a]));
  });
  page.append(links);
  root.replaceChildren(page);
  document.title = 'No map — ATC Ground';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

void start();
