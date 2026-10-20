/**
 * fast-check properties — the shared configuration for every property-based
 * test in this project.
 *
 * Every property test imports `PROPERTY` from here. Nothing sets `numRuns` or
 * `seed` inline, because a property test that silently uses different settings
 * from its neighbour cannot be replayed from a failure seed.
 *
 * Source of truth: `testkit.manifest.ts` → `entities[].fields`, and
 * `Test/blueprint/manifest.schema.ts` → `EDGE_CASES`.
 */

import fc from 'fast-check';
import type { Field, FieldType } from '../../Test/blueprint/manifest.schema.ts';
import { manifest } from '../../testkit.manifest.ts';

/**
 * The default property settings.
 *
 * `numRuns` — 100 is fast-check's default and is enough to catch a broken
 * generator. Raise it for a suspected rare case, not globally.
 *
 * `seed` — pinned so a run is reproducible. When a property fails, fast-check
 * prints the failing seed; replay it with `fc.assert(prop, { seed: <seed> })`
 * to reproduce exactly.
 *
 * `endOnFailure` — keep going after a failure so one run reports every
 * distinct counterexample instead of only the first.
 */
export const PROPERTY = {
  numRuns: 100,
  endOnFailure: true,
  verbose: true,
  // A fixed seed keeps CI runs comparable. Delete it locally to explore.
  // seed: 42,
} as const;

/**
 * Numeric bounds used by the generators, read from the manifest so a field
 * constraint change in the manifest propagates into the tests.
 */
function fieldOf(entityId: string, fieldName: string): Field | undefined {
  const entity = manifest.entities.find((e) => e.id === entityId);
  return entity?.fields.find((f) => f.name === fieldName);
}

const DEFAULT_MIN = 0;
const DEFAULT_MAX = 1_000_000;

/**
 * Generator for a decimal field with the given scale.
 *
 * ⚠️ Money is currently stored as SQLite REAL, so the exact-decimal property
 * (INV-X-005) is expected to fail until open question Q-MONEY-01 is answered.
 * The generator still produces exact decimals — that is the point of the test.
 */
export function decimalArb(field: Field): fc.Arbitrary<number> {
  const scale = field.scale ?? 2;
  const min = field.min ?? DEFAULT_MIN;
  const max = field.max ?? DEFAULT_MAX;
  const factor = 10 ** scale;

  return fc
    .integer({ min: Math.floor(min * factor), max: Math.ceil(max * factor) })
    .map((units) => units / factor);
}

/** Generator for a non-negative integer field, honouring the manifest bounds. */
export function integerArb(field: Field): fc.Arbitrary<number> {
  return fc.integer({
    min: field.min ?? DEFAULT_MIN,
    max: field.max ?? DEFAULT_MAX,
  });
}

/**
 * Generator for a free-text string that satisfies the manifest constraints.
 *
 * Strings that are empty after trimming, carry control characters, or contain
 * markup are excluded on purpose: those are the *negative* cases and they come
 * from `~/testkit/data/bad-inputs.json` and `naughty-strings.json`.
 */
export function stringArb(field: Field): fc.Arbitrary<string> {
  const minLength = field.minLength ?? 1;
  const maxLength = Math.min(field.maxLength ?? 64, 200);

  return fc
    .string({ minLength, maxLength })
    .filter((s) => s.trim().length >= minLength)
    .filter((s) => !/[\u0000-\u001F\u007F]/.test(s))
    .filter((s) => !/<[^>]*>/.test(s));
}

/** Generator for an enum field, restricted to the manifest's declared values. */
export function enumArb(field: Field): fc.Arbitrary<string> {
  const values = field.enum ?? [];
  if (values.length === 0) {
    throw new Error(`Enum field "${field.name}" has no declared values.`);
  }
  return fc.constantFrom(...values);
}

/** Generator for an email field. */
export function emailArb(field: Field): fc.Arbitrary<string> {
  return fc.emailAddress();
}

/** Generator for a datetime field. */
export function datetimeArb(field: Field): fc.Arbitrary<Date> {
  return fc.date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2030-01-01T00:00:00Z') });
}

/**
 * Pick a generator from the manifest field type.
 *
 * The mapping mirrors `EDGE_CASES` in `manifest.schema.ts` — the same table
 * that drives the negative-case matrix, so a field type cannot mean one thing
 * in the generator and another in the edge-case list.
 */
export function generatorFor(field: Field): fc.Arbitrary<unknown> {
  const type: FieldType = field.type;

  switch (type) {
    case 'string':
    case 'text':
      return stringArb(field);
    case 'integer':
      return integerArb(field);
    case 'decimal':
      return decimalArb(field);
    case 'boolean':
      return fc.boolean();
    case 'enum':
      return enumArb(field);
    case 'email':
      return emailArb(field);
    case 'datetime':
    case 'date':
      return datetimeArb(field);
    case 'url':
      return fc.webUrl();
    case 'uuid':
      return fc.uuid();
    case 'json':
      return fc.json();
    case 'file':
      return fc.constant(null);
    default:
      throw new Error(`No generator for field type "${type}" (field "${field.name}").`);
  }
}

/** Generator for one field of one entity, resolved by id. */
export function arbFor(entityId: string, fieldName: string): fc.Arbitrary<unknown> {
  const field = fieldOf(entityId, fieldName);
  if (!field) {
    throw new Error(`Field "${fieldName}" not found on entity "${entityId}".`);
  }
  return generatorFor(field);
}

/**
 * The negative inputs for a field type, from the toolkit's data files.
 *
 * Per `contracts/layers.md`: "The agent does not type these by hand."
 */
export async function badInputsFor(type: FieldType): Promise<unknown[]> {
  const { EDGE_CASES } = await import(
    '../../Test/blueprint/manifest.schema.ts'
  );
  const mod = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');

  const file = path.join(os.homedir(), 'testkit', 'data', 'bad-inputs.json');
  const all = JSON.parse(mod.readFileSync(file, 'utf8')) as unknown[];

  const wanted = EDGE_CASES[type].badInputs;
  return all.filter((v) => wanted.includes(v as string));
}

/** The full naughty-strings set, for free-text fields. */
export async function naughtyStrings(): Promise<string[]> {
  const mod = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');

  const file = path.join(os.homedir(), 'testkit', 'data', 'naughty-strings.json');
  const parsed = JSON.parse(mod.readFileSync(file, 'utf8'));
  return Array.isArray(parsed) ? parsed : (parsed as any).strings ?? [];
}
