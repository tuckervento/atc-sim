// What the game understood the player to say, per aircraft (Phase 3 PLAN 3A.6): the record the
// flight strips show (PRD §5: "the instruction as the game understood the player, never the
// pilot's readback"). The sim keeps only the pilot's version (`clearance.taxi`), which from 3C.2
// can carry a pilot's mistake; this keeps the player's. Pure: no DOM.
//
// It holds what pilots' mistakes can change (3C.2: runway, taxiway, turn, hold-short), the taxi,
// and the handoff. Crossing clearances, hold position and tower's answers are read from the sim.
//
// It folds each command by the sim's own contract (apply.ts; docs/terse-syntax.md, "How the sim
// applies commands"): only what the pilot took counts. Each instruction draws exactly one
// `command-applied`, `unable` or `ambiguous` event, in order, so they're matched by position. A
// refused taxi is kept aside for one transmission, as apply.ts keeps `refusedTaxi`, so a
// correction right after it corrects that taxi (P.20).

import { correctedEnd, handoffStands, type Command, type Correction, type Handoff, type Taxi } from '../../sim/commands.ts';
import type { SimEvent } from '../../sim/sim.ts';

export interface Understood {
  /** The last taxi the pilot took, with corrections and added hold-shorts folded in, as the player said them. null: none yet. */
  taxi: Taxi | null;
  /** The last handoff the pilot took. null: none. */
  handoff: Pick<Handoff, 'mode' | 'facility'> | null;
  /** A taxi the pilot couldn't follow, kept for the next transmission's correction (apply.ts `refusedTaxi`). */
  refused: Taxi | null;
}

const NONE: Understood = { taxi: null, handoff: null, refused: null };

const OUTCOMES: ReadonlySet<string> = new Set(['command-applied', 'unable', 'ambiguous']);

/**
 * The record after `command`, given the events applying it caused at once (the session's drain
 * right after `applyCommand`). Returns `prev` unchanged for anything but a transmission to an
 * aircraft on ground's frequency. Throws if the events don't answer each instruction once: the
 * sim broke the contract this relies on.
 */
export function understand(prev: Understood | undefined, command: Command, events: readonly SimEvent[]): Understood | undefined {
  if (command.type !== 'transmission' || command.callsign === null) return prev;
  const callsign = command.callsign;
  const mine = events.filter((e) => e.callsign === callsign);
  if (mine.some((e) => e.type === 'not-on-frequency') || events.some((e) => e.type === 'unknown-callsign' && e.callsign === callsign)) return prev;
  const outcomes = mine.filter((e) => OUTCOMES.has(e.type));
  if (outcomes.length !== command.instructions.length) {
    throw new Error(`${callsign}: ${command.instructions.length} instructions drew ${outcomes.length} answers (${outcomes.map((e) => e.type).join(', ')})`);
  }
  let rec: Understood = prev ?? NONE;
  const kept = rec.refused;
  command.instructions.forEach((instruction, i) => {
    const taken = outcomes[i]?.type === 'command-applied';
    switch (instruction.type) {
      case 'taxi':
        rec = taken ? retaxied(rec, structuredClone(instruction)) : { ...rec, refused: structuredClone(instruction) };
        return;
      case 'correction': {
        const base = rec.refused ?? rec.taxi;
        if (!changesRoute(instruction) || base === null) return;
        const corrected = corrects(base, instruction);
        if (taken) rec = retaxied(rec, corrected);
        else if (rec.refused !== null) rec = { ...rec, refused: corrected };
        return;
      }
      case 'hold-short':
        if (taken && rec.taxi !== null) rec = { ...rec, taxi: { ...rec.taxi, holdShort: [...rec.taxi.holdShort, structuredClone(instruction.target)] } };
        return;
      case 'handoff':
        if (taken) rec = { ...rec, handoff: { mode: instruction.mode, facility: instruction.facility } };
        return;
      default:
        return;
    }
  });
  // As apply.ts: a refused taxi answers the exchange just before; a say-again alone doesn't end it.
  const onlySayAgain = command.instructions.every((i) => i.type === 'say-again');
  if (rec.refused === kept && !onlySayAgain) rec = { ...rec, refused: null };
  return rec;
}

/** The record with `taxi` taken: a handoff that isn't for where it now goes is dropped, as the sim drops it (3B.3). */
function retaxied(rec: Understood, taxi: Taxi): Understood {
  const handoff = rec.handoff && handoffStands(rec.handoff.facility, taxi.to) ? rec.handoff : null;
  return { ...rec, taxi, handoff, refused: null };
}

function changesRoute(c: Correction): boolean {
  return c.to !== null || c.via !== null || c.turns.length > 0 || c.holdShort !== null;
}

/** `base` with a correction's route parts in place (apply.ts `applyCorrection`): given parts replace, turns set the first item on that taxiway. */
function corrects(base: Taxi, c: Correction): Taxi {
  let via = c.via ?? base.via;
  for (const fix of c.turns) {
    const i = via.findIndex((item) => item.taxiway === fix.taxiway);
    if (i >= 0) via = via.map((item, k) => (k === i ? { ...item, turn: fix.turn } : item));
  }
  return structuredClone({ type: 'taxi', via, ...correctedEnd(base, c) });
}
