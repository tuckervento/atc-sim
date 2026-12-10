// The JSON schema the interpreter answers in: OpenAI's strict structured output (`text.format`
// with `strict: true`), Phase 0's pick. Ported from spikes/voice-loop/interp/schema.ts in the
// configuration Phase 0 ran live (shared sub-schemas inline, nullable parts as anyOf [X, null]).
//
// It mirrors `Transmission` in src/sim/commands.ts: the same field names and nesting, every field
// required, null for "not given". OpenAI's strict mode shaped it: the root is an object, every
// property is in `required`, `additionalProperties` is false everywhere, and discriminators are
// one-value enums (OpenAI doesn't list `const`).
//
// Two unions are flattened to `{kind, name}` objects, as in Phase 0 (they give the same JSON):
// - Destination: `name` is string-or-null for every kind. commands.ts requires a name for a
//   runway; answer.ts enforces that.
// - HoldShortTarget: `kind` an enum, `name` a string. That's exact.
//
// Everything the schema can't say (name and runway formats, non-empty lists, the correction
// rules) is checked by answer.ts. The instruction and destination tables are keyed by the
// command types, so a type added to commands.ts fails the typecheck here until it's added.

import type { Destination, Instruction } from '../sim/commands.ts';
import type { JsonSchema } from './protocol.ts';

type Json = JsonSchema;

const str = (description?: string): Json => (description ? { type: 'string', description } : { type: 'string' });
const nullableStr = (description: string): Json => ({ type: ['string', 'null'], description });
const tag = (value: string): Json => ({ type: 'string', enum: [value] });
const orNull = (schema: Json): Json => ({ anyOf: [schema, { type: 'null' }] });

function obj(properties: Record<string, Json>, description?: string): Json {
  const o: Json = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
  if (description) o.description = description;
  return o;
}

const RUNWAY_DESC = "FAA style, no leading zero: '31L', '4R', '13'";
const NAME_DESC = "Airport ID, uppercase: 'A', 'KE', 'T4'";

/** Every destination kind, in commands.ts order. */
const DESTINATION_KINDS: Readonly<Record<Destination['kind'], true>> = {
  runway: true,
  ramp: true,
  pad: true,
  'penalty-box': true,
  hardstand: true,
  hangar: true,
  limit: true,
};

const turn: Json = { enum: ['left', 'right', null], description: 'Turn onto this taxiway, only when the controller said one' };
const routeItem = obj({ taxiway: str(NAME_DESC), turn });
const route: Json = { type: 'array', items: routeItem, description: 'Taxiways in the order taxied' };
const target = obj({
  kind: { type: 'string', enum: ['taxiway', 'runway'] },
  name: str('Taxiway ID or runway'),
});
const holdShortList: Json = { type: 'array', items: target };
const place = obj({
  kind: { type: 'string', enum: Object.keys(DESTINATION_KINDS).filter((k) => k !== 'limit') },
  name: nullableStr(
    "Runway for kind runway; terminal ramp ID ('T4') or null for ramp; null for pad, penalty-box, hardstand and hangar unless named",
  ),
});
/** An open taxi (3D.4), the command's own shape: { kind: 'limit', target }. */
const limit = obj(
  { kind: tag('limit'), target },
  '"Taxi via A, B, hold short of C" with no destination: C, where it stops and waits, is the limit (the last hold-short said)',
);
const destination: Json = { anyOf: [place, limit] };
const crossPart = obj({ runways: { type: 'array', items: str(RUNWAY_DESC) }, at: nullableStr('Taxiway where it crosses, or null') });

const INSTRUCTIONS: Readonly<Record<Instruction['type'], Json>> = {
  taxi: obj({ type: tag('taxi'), to: destination, via: route, holdShort: holdShortList }),
  'hold-short': obj({ type: tag('hold-short'), target }),
  'hold-position': obj({ type: tag('hold-position') }),
  continue: obj({ type: tag('continue') }),
  cross: obj({
    type: tag('cross'),
    runways: { type: 'array', items: str(RUNWAY_DESC) },
    at: nullableStr('Taxiway where it crosses, or null'),
  }),
  handoff: obj({
    type: tag('handoff'),
    mode: { type: 'string', enum: ['monitor', 'contact'] },
    facility: { type: 'string', enum: ['tower', 'ramp'] },
    frequency: nullableStr("MHz as written, trailing zeros dropped: '119.1'; null if not given"),
  }),
  correction: obj({
    type: tag('correction'),
    to: orNull(place),
    via: orNull(route),
    turns: { type: 'array', items: obj({ taxiway: str(NAME_DESC), turn: { type: 'string', enum: ['left', 'right'] } }) },
    holdShort: orNull(holdShortList),
    cross: orNull(crossPart),
  }),
  atis: obj({
    type: tag('atis'),
    letter: str('One letter A-Z'),
    altimeter: nullableStr("Four digits: '2992'; null if not given"),
  }),
  'say-again': obj({ type: tag('say-again') }),
  'ground-stop': obj({ type: tag('ground-stop'), destination: str("Destination airport code: 'ATL'") }),
  'release-time': obj({ type: tag('release-time'), time: str("24-hour 'HH:MM'") }),
  'hold-for-release': obj({ type: tag('hold-for-release') }),
  'expect-delay': obj({ type: tag('expect-delay'), minutes: { type: 'integer', description: 'Whole minutes' } }),
};

export const TRANSMISSION_SCHEMA: JsonSchema = obj({
  type: tag('transmission'),
  callsign: nullableStr("ICAO flight ID without 'heavy': 'DAL4', 'UAE202'; null only for an unknown station"),
  instructions: {
    type: 'array',
    description: 'In spoken order. At least one.',
    items: { anyOf: Object.values(INSTRUCTIONS) },
  },
});
