// Every line the radio says (PRD §6.2, §4.5), as text: the pilots' readbacks of the player's
// instructions, their calls to ground, and their answers when they can't comply. Wording comes from templates, never from a language model, so it's fast
// and always well-formed. Ported from spikes/voice-loop/live/readback.ts.
//
// Rules:
// - A readback ends with the callsign ("Hold short Bravo, Delta four."); a pilot's own call
//   starts with "Ground" and the callsign ("Ground, Delta four, taxiing on Kilo Foxtrot.").
// - No line carries a digit: names and numbers are words (spoken.ts).
// - Several wordings per line, picked by the context's seeded rng; each flight is terse or
//   chatty for the whole session (styleFor), and chatty pilots get extra wordings.
// - Nothing names the airport: pilots call "Ground", not the airport's own Ground, so any
//   airport works.
// - The sim's `unable` reasons are written for the event log, so a pilot says a plain unable
//   for the kind of instruction and the log says why.
// - Tower says nothing on the radio: its answers to crossing requests are text in the event log
//   only (P.12; Q: "a waste of airtime and money").
//
// Which events actually go on the air is the caller's choice (2.5). This file says how each
// one sounds.

import type { AddressedTransmission, HoldShortTarget, Instruction, Place, RouteItem } from '../sim/commands.ts';
import type { SimEvent } from '../sim/sim.ts';
import type { RadioNames } from './names.ts';
import { fnv, pick, type Rng } from './rng.ts';
import { citySpoken, digitsSpoken, frequencySpoken, letterSpoken, minutesWords, nameSpoken, runwaySpoken, timeSpoken, wordsInName } from './spoken.ts';

export type Speaker = 'pilot';

export interface RadioLine {
  speaker: Speaker;
  /** The aircraft it's from; null for "station calling Ground". */
  callsign: string | null;
  text: string;
}

export type Style = 'terse' | 'chatty';

/** A flight's style, fixed for the session by the seed. */
export function styleFor(callsign: string, seed: number): Style {
  return fnv(`${seed}:${callsign}`) % 2 === 0 ? 'terse' : 'chatty';
}

export interface LineContext {
  names: RadioNames;
  /** "Delta four", "Speedbird one seventy-five heavy" (callsigns.ts). */
  spokenCallsign(callsign: string): string;
  style(callsign: string): Style;
  /** The session's time of day at `tick`, "14:52" (3B.1): a release time as the pilot says it. */
  timeOfDay(tick: number): string;
  rng: Rng;
}

// ---- pieces -------------------------------------------------------------------------------

function cap(s: string): string {
  return s.length === 0 ? s : `${s[0]?.toUpperCase()}${s.slice(1)}`;
}

function runways(designators: readonly string[]): string {
  return designators.map(runwaySpoken).join(' and ');
}

function targetSpoken(t: HoldShortTarget, rng: Rng): string {
  if (t.kind === 'taxiway') return nameSpoken(t.name);
  return pick(rng, [runwaySpoken(t.name), `runway ${runwaySpoken(t.name)}`]);
}

function targetsSpoken(ts: readonly HoldShortTarget[], rng: Rng): string {
  const words = ts.map((t) => targetSpoken(t, rng));
  if (words.length <= 1) return words[0] ?? '';
  const head = words.slice(0, -1).join(', ');
  const last = words[words.length - 1];
  return pick(rng, [`${head} and ${last}`, `${head}, then ${last}`]);
}

function routeSpoken(via: readonly RouteItem[], rng: Rng): string {
  return via
    .map((r) => {
      const n = nameSpoken(r.taxiway);
      return r.turn === null ? n : pick(rng, [`${r.turn} ${n}`, `${r.turn} on ${n}`]);
    })
    .join(', ');
}

/** "the Kilo pad", "the South Hardstand": a display name with "the", unless it has one. */
function withThe(display: string): string {
  const said = wordsInName(display);
  return /^the /i.test(said) ? said : `the ${said}`;
}

/** A destination as a noun phrase: "three one left", "the Terminal four ramp", "the company hangar". */
function destinationSpoken(d: Place, ctx: LineContext): string {
  if (d.kind === 'runway') return pick(ctx.rng, [runwaySpoken(d.name), `runway ${runwaySpoken(d.name)}`]);
  const display = ctx.names.destination(d);
  switch (d.kind) {
    case 'ramp':
      return display === null ? 'the ramp' : `the ${wordsInName(display)} ramp`;
    case 'pad':
      return display === null ? 'the pad' : withThe(display);
    case 'penalty-box':
      return display === null ? 'the penalty box' : withThe(display);
    case 'hardstand':
      return display === null ? 'the hardstand' : withThe(display);
    case 'hangar':
      return display === null ? 'the company hangar' : withThe(display);
  }
}

function holdsClause(ts: readonly HoldShortTarget[], rng: Rng): string {
  return ts.length === 0 ? '' : `, hold short ${targetsSpoken(ts, rng)}`;
}

// ---- readbacks ----------------------------------------------------------------------------

function taxiPhrase(i: Extract<Instruction, { type: 'taxi' }>, style: Style, ctx: LineContext): string {
  const { rng } = ctx;
  const route = routeSpoken(i.via, rng);
  if (i.to.kind === 'limit') {
    // An open taxi (3D.4): the limit is the last hold-short said.
    const holds = `hold short ${targetsSpoken([...i.holdShort, i.to.target], rng)}`;
    const terse = [`${route}, ${holds}`, `taxi via ${route}, ${holds}`];
    const chatty = [`okay, ${route}, ${holds}`, `roger, via ${route}, ${holds}`];
    return pick(rng, style === 'terse' ? terse : [...terse, ...chatty]);
  }
  const holds = holdsClause(i.holdShort, rng);
  const dest = destinationSpoken(i.to, ctx);
  const bare = dest.replace(/^the /, '');
  const terse =
    i.to.kind === 'runway'
      ? [`${dest}, ${route}${holds}`, `${route} to ${dest}${holds}`, `taxi ${dest} via ${route}${holds}`]
      : [`${bare} via ${route}${holds}`, `${route} to ${dest}${holds}`, `${route}, ${dest}${holds}`];
  const chatty =
    i.to.kind === 'runway'
      ? [`okay, ${dest} via ${route}${holds}`, `${dest}, taxi via ${route}${holds}`, `alright, ${route}, ${dest}${holds}`]
      : [`okay, ${route} to ${dest}${holds}`, `roger, ${bare} via ${route}${holds}`, `${route} over to ${dest}${holds}`];
  return pick(rng, style === 'terse' ? terse : [...terse, ...chatty]);
}

function crossPhrase(rws: readonly string[], at: string | null, rng: Rng): string {
  const where = at === null ? '' : ` at ${nameSpoken(at)}`;
  return pick(rng, [`cross ${runways(rws)}${where}`, `crossing ${runways(rws)}${where}`]);
}

function correctionPhrase(i: Extract<Instruction, { type: 'correction' }>, style: Style, ctx: LineContext): string {
  const { rng } = ctx;
  const parts: string[] = [];
  if (i.to) parts.push(destinationSpoken(i.to, ctx));
  if (i.via) parts.push(routeSpoken(i.via, rng));
  for (const t of i.turns) parts.push(pick(rng, [`${t.turn} on ${nameSpoken(t.taxiway)}`, `${t.turn} turn on ${nameSpoken(t.taxiway)}`]));
  if (i.holdShort) parts.push(`hold short ${targetsSpoken(i.holdShort, rng)}`);
  if (i.cross) parts.push(crossPhrase(i.cross.runways, i.cross.at, rng));
  const lead = style === 'terse' ? ['', 'correction, '] : ['', 'correction, ', 'sorry about that, ', 'my mistake, '];
  return `${pick(rng, lead)}${parts.join(', ')}`;
}

function handoffPhrase(i: Extract<Instruction, { type: 'handoff' }>, style: Style, rng: Rng): string {
  const freq = i.frequency === null ? '' : ` ${frequencySpoken(i.frequency)}`;
  const options = [`${i.mode} ${i.facility}${freq}`, `over to ${i.facility}${freq}`];
  if (i.mode === 'contact') options.push(`switching to ${i.facility}${freq}`);
  if (style === 'chatty') options.push(`${i.mode} ${i.facility}${freq}, so long`, `over to ${i.facility}${freq}, good day`);
  return pick(rng, options);
}

/** A check-in's release time, after the rest: ", we've got a fourteen fifty-two release". */
function releasePhrase(time: string, style: Style, rng: Rng): string {
  return pick(rng, style === 'chatty' ? [`, we've got a ${time} release`, `, we have a release time of ${time}`] : [`, release ${time}`, `, ${time} release`]);
}

/** `releaseTime` "1452" in the terse form, or "14:52". */
function clockTime(time: string): string {
  return /^\d{4}$/.test(time) ? `${time.slice(0, 2)}:${time.slice(2)}` : time;
}

function phrase(i: Exclude<Instruction, { type: 'say-again' | 'hold-short' }>, style: Style, ctx: LineContext): string {
  const { rng } = ctx;
  const chatty = style === 'chatty';
  switch (i.type) {
    case 'taxi':
      return taxiPhrase(i, style, ctx);
    case 'hold-position':
      return pick(rng, chatty ? ['holding position', 'okay, holding', 'stopping, holding position'] : ['holding position', 'hold position', 'holding']);
    case 'continue':
      return pick(rng, chatty ? ['continuing, thanks', 'okay, moving', 'continuing'] : ['continuing', 'continue taxi', 'continue']);
    case 'cross':
      return `${chatty ? pick(rng, ['', 'okay, ']) : ''}${crossPhrase(i.runways, i.at, rng)}`;
    case 'handoff':
      return handoffPhrase(i, style, rng);
    case 'correction':
      return correctionPhrase(i, style, ctx);
    case 'atis': {
      const letter = letterSpoken(i.letter);
      const alt = i.altimeter === null ? '' : `, ${digitsSpoken(i.altimeter)}`;
      return pick(rng, chatty ? [`copy ${letter}${alt}`, `have ${letter} now${alt}`, `okay, ${letter}${alt}`] : [`${letter}${alt}`, `copy ${letter}${alt}`, `have ${letter}${alt}`]);
    }
    case 'ground-stop': {
      const city = citySpoken(i.destination);
      return pick(rng, chatty ? [`copy the ground stop for ${city}`, `okay, ground stop ${city}`, `ground stop ${city}`] : [`ground stop ${city}`, `copy ground stop ${city}`]);
    }
    case 'release-time': {
      const t = timeSpoken(clockTime(i.time), rng);
      return pick(rng, chatty ? [`okay, release time ${t}`, `copy, release ${t}`] : [`release ${t}`, `${t} release`]);
    }
    case 'hold-for-release':
      return pick(rng, chatty ? ['copy, hold for release', 'okay, holding for release'] : ['hold for release', 'holding for release']);
    case 'expect-delay': {
      const n = pick(rng, [minutesWords(i.minutes), i.minutes < 100 ? digitsSpoken(String(i.minutes)) : minutesWords(i.minutes)]);
      return pick(rng, chatty ? [`copy, about ${n} minutes`, `okay, ${n} minutes`, `expect ${n} minutes`] : [`${n} minutes`, `expect ${n} minutes`]);
    }
  }
}

/**
 * The pilot's readback of `t`. Hold-shorts in a row are read back together ("hold short Bravo
 * and three one right"). A say-again is answered with `repeat`, the pilot's last line in full
 * (after reading back anything else in the same transmission); with no last line, "go ahead".
 */
export function readback(t: AddressedTransmission, ctx: LineContext, repeat: string | null): RadioLine {
  const cs = ctx.spokenCallsign(t.callsign);
  const style = ctx.style(t.callsign);
  const parts: string[] = [];
  let sayAgain = false;
  const ins = t.instructions;
  for (let k = 0; k < ins.length; k++) {
    const cur = ins[k];
    if (!cur) continue;
    if (cur.type === 'say-again') {
      sayAgain = true;
      continue;
    }
    if (cur.type === 'hold-short') {
      const targets: HoldShortTarget[] = [];
      for (let next = ins[k]; next?.type === 'hold-short'; next = ins[++k]) targets.push(next.target);
      k--;
      const lead = style === 'chatty' ? pick(ctx.rng, ['', 'okay, ', 'roger, ']) : '';
      parts.push(`${lead}${pick(ctx.rng, ['hold short', 'holding short'])} ${targetsSpoken(targets, ctx.rng)}`);
      continue;
    }
    parts.push(phrase(cur, style, ctx));
  }
  const body = parts.length === 0 ? null : `${cap(parts.join(', '))}, ${cs}.`;
  if (!sayAgain) {
    if (body === null) throw new Error(`${t.callsign}: a transmission with no instructions`);
    return { speaker: 'pilot', callsign: t.callsign, text: body };
  }
  const again = repeat ?? `Ground, ${cs}, go ahead.`;
  return { speaker: 'pilot', callsign: t.callsign, text: body === null ? again : `${body} ${again}` };
}

// ---- the interpreter's "not understood" ---------------------------------------------------

/** The addressed pilot, when the game couldn't work out the instruction (PRD §6.1). */
export function sayAgainLine(callsign: string, ctx: LineContext): RadioLine {
  const cs = ctx.spokenCallsign(callsign);
  return { speaker: 'pilot', callsign, text: pick(ctx.rng, [`Say again for ${cs}.`, `Say again, ${cs}.`, `Sorry, say again for ${cs}.`]) };
}

/**
 * A taxi with a route and neither a destination nor a hold-short (review-fixes 2.1): the pilot says what's missing. Each
 * wording names the route, as the player has to give it again: a hold-short alone isn't joined to it.
 */
export function missingLimitLine(callsign: string, ctx: LineContext): RadioLine {
  const cs = ctx.spokenCallsign(callsign);
  const asks = ['Need a destination or a hold short with that route', 'That route needs a destination or a hold short', 'Give us that route with a destination or a hold short'];
  return { speaker: 'pilot', callsign, text: `${pick(ctx.rng, asks)}, ${cs}.` };
}

/** When the game can't work out who was addressed (PRD §6.1). */
export function stationCallingLine(): RadioLine {
  return { speaker: 'pilot', callsign: null, text: 'Station calling Ground, say again.' };
}

// ---- lines from sim events ----------------------------------------------------------------

function unablePhrase(instruction: Instruction, style: Style, rng: Rng): string {
  switch (instruction.type) {
    case 'taxi':
    case 'correction':
      return pick(rng, style === 'chatty' ? ['unable, verify the route', 'unable that route, say again the route', "we can't make that route work, verify the route"] : ['unable, verify the route', 'unable that route']);
    case 'cross':
      return pick(rng, ['unable the crossing', 'unable to cross']);
    case 'hold-short':
      return pick(rng, ['unable to hold short there', 'unable that hold short']);
    case 'continue':
      return pick(rng, ['unable to continue', 'unable']);
    default:
      return 'unable';
  }
}

/**
 * The line `event` puts on the radio, or null for one that says nothing (most events: they're
 * shown on the map or in the log).
 */
export function eventLine(event: SimEvent, ctx: LineContext): RadioLine | null {
  const pilot = (callsign: string, said: (cs: string, style: Style) => string): RadioLine => ({
    speaker: 'pilot',
    callsign,
    text: said(ctx.spokenCallsign(callsign), ctx.style(callsign)),
  });
  const { rng } = ctx;
  switch (event.type) {
    case 'check-in':
      return pilot(event.callsign, (cs, style) => {
        const lane = nameSpoken(event.taxilane);
        const atis = event.atis === null ? '' : pick(rng, [`, information ${letterSpoken(event.atis)}`, `, with ${letterSpoken(event.atis)}`]);
        const where = pick(rng, style === 'chatty' ? [`taxiing on ${lane}`, `out of the ramp on ${lane}, ready to taxi`, `on ${lane}, ready to taxi`] : [`taxiing on ${lane}`, `on ${lane}`]);
        // A release time (3B.1; the PRD tags the wording [Unverified]). No draw without one, so those lines are as before.
        const release = event.release === null ? '' : releasePhrase(timeSpoken(ctx.timeOfDay(event.release.tick), rng), style, rng);
        return `Ground, ${cs}, ${where}${atis}${release}.`;
      });
    case 'clear-of-runway':
      return pilot(event.callsign, (cs, style) => {
        const at = event.exit === null ? '' : ` at ${nameSpoken(event.exit)}`;
        const rw = runwaySpoken(event.runwayEnd);
        return `Ground, ${cs}, ${pick(rng, style === 'chatty' ? [`clear of ${rw}${at}`, `we're clear of ${rw}${at}`] : [`clear of ${rw}${at}`, `clear ${rw}${at}`])}.`;
      });
    case 'arrived': {
      const to = event.destination;
      if (to.kind === 'runway') {
        const { taxiway } = ctx.names.holdLine(to.holdShort);
        const at = taxiway === null ? '' : ` at ${nameSpoken(taxiway)}`;
        const rw = runwaySpoken(to.runwayEnd);
        return pilot(event.callsign, (cs) => `Ground, ${cs}, ${pick(rng, [`holding short ${rw}${at}`, `holding short of ${rw}${at}`])}.`);
      }
      if (to.kind === 'ramp') {
        const entrance = nameSpoken(ctx.names.entrance(to.rampHandoff));
        const terminal = wordsInName(ctx.names.terminal(to.terminal));
        return pilot(event.callsign, (cs) => `Ground, ${cs}, ${pick(rng, [`at ${entrance} for the ${terminal} ramp`, `at the ${terminal} ramp, ${entrance}`])}.`);
      }
      if (to.kind === 'limit') {
        // At an open taxi's limit (3D.4): as at any hold-short, a taxiway by name, a runway with
        // the taxiway its hold line is on.
        if (to.target.kind === 'taxiway') {
          const tw = nameSpoken(to.target.name);
          return pilot(event.callsign, (cs) => `Ground, ${cs}, holding short of ${tw}.`);
        }
        const taxiway = to.stop.holdShort === null ? null : ctx.names.holdLine(to.stop.holdShort).taxiway;
        const where = `${runwaySpoken(to.target.name)}${taxiway === null ? '' : ` at ${nameSpoken(taxiway)}`}`;
        return pilot(event.callsign, (cs) => `Ground, ${cs}, ${pick(rng, [`holding short ${where}`, `holding short of ${where}`])}.`);
      }
      return null;
    }
    case 'still-holding-short': {
      // A little impatient: no "monitor tower" after 30 s at the hold (PRD §4.2 step 5).
      const { taxiway } = ctx.names.holdLine(event.holdShort);
      const where = `${runwaySpoken(event.runwayEnd)}${taxiway === null ? '' : ` at ${nameSpoken(taxiway)}`}`;
      return pilot(event.callsign, (cs, style) => {
        const terse = [`still holding short ${where}`, `still holding short of ${where}`];
        const chatty = [`we're still holding short of ${where}`, `still holding short ${where}, ready to go`];
        return `Ground, ${cs}, ${pick(rng, style === 'chatty' ? [...terse, ...chatty] : terse)}.`;
      });
    }
    case 'holding-short': {
      let short: string;
      if (event.target?.kind === 'taxiway') short = nameSpoken(event.target.name);
      else if (event.holdShort !== null) {
        const line = ctx.names.holdLine(event.holdShort);
        short = `${runways(line.runways)}${line.taxiway === null ? '' : ` at ${nameSpoken(line.taxiway)}`}`;
      } else throw new Error(`${event.callsign}: holding short at ${event.node} of neither a hold line nor a taxiway`);
      return pilot(event.callsign, (cs) => `Ground, ${cs}, holding short of ${short}.`);
    }
    case 'unable':
      return pilot(event.callsign, (cs, style) => `${cap(unablePhrase(event.instruction, style, rng))}, ${cs}.`);
    case 'ambiguous': {
      const tw = nameSpoken(event.taxiway);
      return pilot(event.callsign, (cs, style) => `${cap(pick(rng, style === 'chatty' ? [`left or right on ${tw}`, `which way on ${tw}`, `say again, left or right on ${tw}`] : [`left or right on ${tw}`, `which way on ${tw}`]))}, ${cs}?`);
    }
    case 'unknown-callsign':
      return stationCallingLine();
    // Off the air: not ground's to hear, shown on the map or in the log, or answered elsewhere
    // (say-again-callsign: whoever called last repeats it, which the radio keeps track of).
    // Tower's crossing answers are log text only (P.12), as are tower's exit priorities (P.19).
    case 'exit-priorities':
    case 'exit-priorities-unable':
    case 'crossing-approved':
    case 'crossing-held':
    case 'crossing-unable':
    case 'crossing-cancelled':
    case 'not-on-frequency':
    case 'say-again-callsign':
    case 'command-applied':
    case 'entered-runway':
    case 'crossed-runway':
    case 'stopped-for-traffic':
    case 'crossing-requested':
    case 'tower-accepted':
    case 'lining-up':
    case 'takeoff-roll':
    case 'took-off':
    case 'departed':
    case 'landed':
    case 'go-around':
    case 'pushback':
    case 'ramp-accepted':
    case 'ramp-waiting':
    // Ramp's, off ground's frequency (3A.11): the event log says it.
    case 'ramp-entrance-closed':
    case 'arrived-at-gate':
    case 'turnaround':
    case 'towed-to-hangar':
    case 'unauthorized-crossing':
    case 'session-ended':
    case 'gridlock':
    // Warm start's full terminal (3A.10): the event log says it.
    case 'warm-start-short':
    // The player's tug: no radio call (PRD §8.7); the event log shows it.
    case 'tow-called':
    case 'tow-cancelled':
    case 'tow-refused':
    case 'tow-started':
    case 'tow-finished':
    // A missed release window (3B.2): the event log says it; telling the pilot the new time is the
    // player's (C12, "release time one five zero seven").
    case 'release-missed':
    case 'release-late':
    // Ramp metering on or off (3B.4): the event log says it; ramp's held departures haven't called.
    case 'metering':
    // The traffic manager's (3B.5): the status bar, the strips and the log say them; telling the
    // pilot is the player's (C12).
    case 'ground-stop-issued':
    case 'ground-stop-lifted':
    case 'release-changed':
    // The ATIS changing (3C.1): the event log says it, and the status bar shows the letter.
    case 'atis-changed':
      return null;
    default:
      return event satisfies never;
  }
}
