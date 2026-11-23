// The interpreter's schema and answer reader against the console's own commands (Phase 2 PLAN,
// 2.3): every valid transmission in src/sim/terse.test.ts, as JSON, must pass the strict schema,
// and readAnswer must give it back deep-equal. Here rather than in src/voice/ because it reads
// terse.test.ts from disk, which needs Node.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTerse } from '../sim/terse.ts';
import { readAnswer, readTerse, toTerse } from '../voice/answer.ts';
import { TRANSMISSION_SCHEMA } from '../voice/schema.ts';

const TERSE_TESTS = join(import.meta.dirname, '..', 'sim', 'terse.test.ts');

/** Every `parse('…')` and `instructions('…', …)` input in terse.test.ts. */
function terseInputs(): string[] {
  const source = readFileSync(TERSE_TESTS, 'utf8');
  return [...source.matchAll(/\b(?:parse|instructions)\('((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] ?? '').replace(/\\(.)/g, '$1'));
}

type Json = Record<string, unknown>;

const KNOWN = new Set(['type', 'enum', 'properties', 'required', 'additionalProperties', 'items', 'anyOf', 'description']);

/**
 * The problems with `value` against `schema`, for the JSON Schema keywords TRANSMISSION_SCHEMA
 * uses. Throws on any other keyword, so the schema can't grow past what this checks.
 */
function schemaErrors(schema: Json, value: unknown, path = '$'): string[] {
  for (const k of Object.keys(schema)) if (!KNOWN.has(k)) throw new Error(`${path}: schema keyword '${k}' isn't checked here`);
  if (schema.anyOf !== undefined) {
    const branches = schema.anyOf as Json[];
    return branches.some((b) => schemaErrors(b, value, path).length === 0) ? [] : [`${path}: matches no anyOf branch: ${JSON.stringify(value)}`];
  }
  const errors: string[] = [];
  if (schema.enum !== undefined && !(schema.enum as unknown[]).includes(value)) errors.push(`${path}: ${JSON.stringify(value)} not in enum`);
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? (schema.type as string[]) : [schema.type as string];
    const typeOf = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
    if (!types.includes(typeOf) && !(typeOf === 'integer' && types.includes('number'))) return [...errors, `${path}: ${typeOf}, expected ${types.join('|')}`];
  }
  if (Array.isArray(value) && schema.items !== undefined) value.forEach((v, i) => errors.push(...schemaErrors(schema.items as Json, v, `${path}[${i}]`)));
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && schema.properties !== undefined) {
    const props = schema.properties as Record<string, Json>;
    const obj = value as Json;
    for (const k of (schema.required as string[] | undefined) ?? []) if (!Object.hasOwn(obj, k)) errors.push(`${path}.${k}: missing`);
    for (const [k, v] of Object.entries(obj)) {
      const p = props[k];
      if (p === undefined) {
        if (schema.additionalProperties === false) errors.push(`${path}.${k}: not allowed`);
      } else errors.push(...schemaErrors(p, v, `${path}.${k}`));
    }
  }
  return errors;
}

/** Every object schema inside `schema`, with its path. */
function objectSchemas(schema: unknown, path = '$'): Array<{ path: string; schema: Json }> {
  if (Array.isArray(schema)) return schema.flatMap((s, i) => objectSchemas(s, `${path}[${i}]`));
  if (schema === null || typeof schema !== 'object') return [];
  const s = schema as Json;
  const own = s.type === 'object' || (Array.isArray(s.type) && s.type.includes('object')) ? [{ path, schema: s }] : [];
  return [...own, ...Object.entries(s).flatMap(([k, v]) => objectSchemas(v, `${path}.${k}`))];
}

describe("the interpreter's schema and answer reader, on every valid command in terse.test.ts", () => {
  const transmissions = terseInputs()
    .map((input) => ({ input, result: parseTerse(input) }))
    .flatMap(({ input, result }) => (result.ok && result.command.type === 'transmission' ? [{ input, command: result.command }] : []));

  it('finds them', () => {
    // 55 calls in the file today (2026-11-22), of which two are crossing requests (the T key, not radio).
    expect(transmissions.length).toBeGreaterThanOrEqual(45);
  });

  it('passes the schema, as JSON', () => {
    const failures = transmissions.flatMap(({ input, command }) => schemaErrors(TRANSMISSION_SCHEMA, JSON.parse(JSON.stringify(command))).map((e) => `${input}: ${e}`));
    expect(failures).toEqual([]);
  });

  it('comes back from readAnswer deep-equal', () => {
    const onFrequency = new Set(transmissions.flatMap(({ command }) => (command.callsign === null ? [] : [command.callsign])));
    for (const { input, command } of transmissions) {
      const read = readAnswer(JSON.stringify(command), onFrequency);
      expect(read, input).toEqual({ ok: true, command, terse: expect.any(String) });
    }
  });

  it('comes back from readTerse, the terse answer reader (2.10), as the same command readAnswer gives', () => {
    const onFrequency = new Set(transmissions.flatMap(({ command }) => (command.callsign === null ? [] : [command.callsign])));
    for (const { input, command } of transmissions) {
      expect(readTerse(toTerse(command), onFrequency), input).toEqual(readAnswer(JSON.stringify(command), onFrequency));
      expect(readTerse(input, onFrequency), input).toEqual({ ok: true, command, terse: expect.any(String) });
    }
  });
});

describe('TRANSMISSION_SCHEMA under OpenAI strict mode', () => {
  it('has additionalProperties false and every property required, on every object', () => {
    const objects = objectSchemas(TRANSMISSION_SCHEMA);
    expect(objects.length).toBeGreaterThan(10);
    const bad = objects.filter(({ schema }) => schema.additionalProperties !== false || JSON.stringify(schema.required) !== JSON.stringify(Object.keys(schema.properties as Json)));
    expect(bad.map((b) => b.path)).toEqual([]);
  });

  it('rejects what the validator here should reject (a check of the check)', () => {
    expect(schemaErrors(TRANSMISSION_SCHEMA, { type: 'transmission', callsign: 'DAL4', instructions: [{ type: 'hold-position', extra: 1 }] })).not.toEqual([]);
    expect(schemaErrors(TRANSMISSION_SCHEMA, { type: 'transmission', callsign: 'DAL4' })).toEqual(['$.instructions: missing']);
    expect(schemaErrors(TRANSMISSION_SCHEMA, { type: 'transmission', callsign: 4, instructions: [] })).not.toEqual([]);
  });
});
