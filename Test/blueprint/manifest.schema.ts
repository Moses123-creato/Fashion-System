/**
 * manifest.schema.ts - the contract every project's manifest must satisfy.
 *
 * A manifest is a single declarative file that describes ONE project:
 * its entities, fields, relationships, business rules, API, UI, and roles.
 * Every test layer is generated from it. Nothing in the toolkit hardcodes
 * "inventory" or "product" - the domain lives entirely in the manifest.
 *
 * The manifest is the single source of truth. If a test and the manifest
 * disagree, the manifest wins and the test is wrong.
 *
 * Run `manifest-lint <file>` to check a manifest against this contract.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Field types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Field types drive the automatic edge-case matrix. Each type maps to a
 * specific slice of ~/testkit/data/bad-inputs.json and to a specific set of
 * property-based generators. See EDGE_CASES below.
 */
export type FieldType =
  | 'string'
  | 'text'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'uuid'
  | 'enum'
  | 'email'
  | 'url'
  | 'json'
  | 'file';

export interface Field {
  /** Snake_case column / attribute name. */
  name: string;
  type: FieldType;
  /** Not nullable and must be present on write. */
  required?: boolean;
  /** Unique across the entity (DB constraint, not just app check). */
  unique?: boolean;
  /** Cannot change after creation. */
  immutable?: boolean;
  /** Current value is hidden from non-privileged roles. */
  sensitive?: boolean;

  // numeric
  min?: number;
  max?: number;
  /** Total digits, decimal only. */
  precision?: number;
  /** Digits after the point, decimal only. Money and quantity live here. */
  scale?: number;

  // string
  minLength?: number;
  maxLength?: number;
  /** Regular expression the value must satisfy. */
  pattern?: string;
  /** Allowed values, enum only. */
  enum?: string[];

  default?: string | number | boolean | null;

  /** Foreign key. */
  references?: Reference;
  description?: string;
  /** Free-text note for the agent: what to confirm with a human. */
  todo?: string;
}

export interface Reference {
  /** Target entity id. */
  entity: string;
  /** Target field, defaults to the target's primary key. */
  field?: string;
  /** DB-level delete behaviour. */
  onDelete?: 'restrict' | 'cascade' | 'set null' | 'no action';
}

// ─────────────────────────────────────────────────────────────────────────────
// Invariants - the depth engine
// ─────────────────────────────────────────────────────────────────────────────

export type InvariantLayer = 'unit' | 'integration' | 'e2e' | 'db';
export type InvariantKind =
  | 'field' //   a single field's value is always in range
  | 'entity' //  a whole entity satisfies a rule
  | 'relation' //  two entities stay consistent
  | 'lifecycle' //  state machine transitions are legal
  | 'concurrency' //  two writers cannot corrupt state
  | 'money' //    decimal precision is exact
  | 'auth' //     role boundaries hold
  | 'data'; //    seeded/derived data is consistent

export interface Invariant {
  /** Stable id, e.g. INV-PROD-004. Used by the traceability matrix. */
  id: string;
  /** Short statement of what must ALWAYS be true. */
  statement: string;
  kind: InvariantKind;
  /** Which layer proves it. */
  layer: InvariantLayer;
  /** Where the rule is actually enforced. */
  enforcedAt?: 'app' | 'db' | 'api' | 'ui';
  /** critical = a violation is a data-loss or money bug. */
  severity: 'critical' | 'high' | 'medium';
  /** Which entity it belongs to, if any. */
  entity?: string;
  /** How to prove it. The agent turns this into a test. */
  how?: string;
  /** True when the rule is derived automatically from the field list. */
  derived?: boolean;
  /** Needs a human decision before it can be tested. */
  todo?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Entities, API, UI, roles
// ─────────────────────────────────────────────────────────────────────────────

export interface Entity {
  id: string;
  label: string;
  /** Table or collection name. */
  table: string;
  /** Primary key field name. */
  pk: string;
  fields: Field[];
  /** Rules that apply to this entity only. */
  invariants?: Invariant[];
  /** How this entity is created in fixtures. */
  factory?: string;
  todo?: string;
}

export interface ApiEndpoint {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** e.g. /api/products/:id */
  path: string;
  /** Which roles may call it. Empty or 'any' means authenticated. */
  roles?: string[];
  /** 'none' for public, 'any' for any authenticated role. */
  auth?: 'none' | 'any' | 'role' | 'owner';
  request?: Field[];
  response?: Field[];
  /** Expected success status codes. */
  statuses?: number[];
  /** What this call changes. Empty = read-only. */
  sideEffects?: string[];
  idempotent?: boolean;
  sortable?: boolean;
  filterable?: boolean;
  searchable?: boolean;
  paginated?: boolean;
  /** Relationship to an entity, e.g. 'product'. */
  entity?: string;
  /** Middleware, rate limit, or pipeline worth asserting on. */
  notes?: string;
  todo?: string;
}

export interface WebRoute {
  /** e.g. /products/:id */
  path: string;
  name: string;
  entity?: string;
  /** Roles that can reach it. */
  roles: string[];
  /** Elements that must be present for the page to be considered working. */
  criticalElements?: string[];
  /** Run axe against this route. Default true. */
  a11y?: boolean;
  /** Forms on the page and what submitting them does. */
  forms?: {
    name: string;
    fields: Field[];
    submit: string;
    /** The behaviour that must hold after submit. */
    expects: string;
  }[];
  /** List/table widgets and their capabilities. */
  lists?: {
    name: string;
    sortable?: boolean;
    filterable?: boolean;
    searchable?: boolean;
    paginated?: boolean;
  }[];
  todo?: string;
}

export interface Lifecycle {
  entity: string;
  states: string[];
  initial: string;
  transitions: {
    from: string;
    to: string;
    trigger: string;
    /** Conditions that must hold for the transition to be legal. */
    guards?: string[];
    /** Role allowed to perform it. */
    role?: string;
    sideEffects?: string[];
  }[];
  /** States you cannot leave. */
  terminal?: string[];
  /** States in which the record can no longer be edited. */
  immutableFrom?: string[];
  todo?: string;
}

export interface Role {
  id: string;
  label: string;
  /** Permission strings like 'product.create', 'movement.post'. */
  permissions: string[];
  /** True if the role can see sensitive fields. */
  seesSensitive?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Root
// ─────────────────────────────────────────────────────────────────────────────

export interface NonFunctional {
  /** p95 budget in ms. */
  latencyP95Ms: number;
  /** Max acceptable failure rate, e.g. 0.01 for 1%. */
  errorRateMax: number;
  /** Max upload size in MB. */
  maxUploadMb?: number;
  /** Endpoints that must be tested under concurrent write. */
  concurrencyCritical?: string[];
}

export interface OpenQuestion {
  id: string;
  /** The question to put to a human. */
  question: string;
  /** Why it matters. */
  why: string;
  /** What is blocked until it is answered. */
  blocks: string[];
}

export interface Manifest {
  project: {
    name: string;
    /** Repo-relative root where the manifest lives. */
    root?: string;
    stack: {
      language: string;
      framework: string;
      orm?: string;
      database?: string;
      apiStyle?: 'rest' | 'graphql' | 'rpc';
      /** Where the OpenAPI spec lives, if one exists. */
      openApiPath?: string;
      /** Test file locations. */
      e2eDir?: string;
      unitDir?: string;
      integrationDir?: string;
      dbDir?: string;
    };
    /** Base URL for the running app, per environment. */
    baseUrl?: { dev?: string; test?: string; staging?: string };
  };

  roles: Role[];
  entities: Entity[];
  api: ApiEndpoint[];
  web: WebRoute[];
  lifecycles?: Lifecycle[];
  invariants?: Invariant[];
  nonFunctional?: NonFunctional;

  /**
   * Decisions a human must make before the affected tests can be written.
   * `manifest-lint` fails while any question with blocking entries remains.
   */
  openQuestions?: OpenQuestion[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Edge-case matrix
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Which entries from ~/testkit/data/bad-inputs.json apply to a given field.
 * The agent uses this to generate negative cases per field automatically -
 * this is where "breadth" becomes "depth" without hand-writing every case.
 */
export const EDGE_CASES: Record<
  FieldType,
  { badInputs: string[]; property: string; notes?: string }
> = {
  string: {
    badInputs: ['', ' ', '/', 'abc', '<script>alert(1)</script>'],
    property:
      'non-empty after trim, no leading/trailing whitespace, no control characters, rejects markup, round-trips unicode',
    notes: 'naughty-strings.json (all 461) applies to every free-text field',
  },
  text: {
    badInputs: ['', ' ', '<script>alert(1)</script>', '😀'],
    property: 'accepts unicode, rejects empty, does not mangle emoji, strips control characters',
  },
  integer: {
    badInputs: ['abc', '1,000,000', '10A0000', '-5', 'NaN', 'Infinity', '99999999999'],
    property: 'integer, finite, within min/max, rejects thousands separators and hex',
  },
  decimal: {
    badInputs: ['abc', '1,000,000', '-5', '1e999', 'NaN', 'Infinity', '0.001'],
    property:
      'exact decimal with at most `scale` fractional digits, no float drift, rejects NaN and Infinity',
    notes: 'money and quantity must never be floats - use a decimal type end to end',
  },
  boolean: {
    badInputs: ['abc', 'NaN', '1'],
    property: 'strictly true or false, rejects everything else',
  },
  date: {
    badInputs: ['abc', 'NaN', '99999999999'],
    property: 'parsable ISO date, rejects impossible calendar dates',
  },
  datetime: {
    badInputs: ['abc', 'NaN', '1e999'],
    property: 'parsable ISO timestamp, timezone aware, rejects unix garbage',
  },
  uuid: {
    badInputs: ['abc', '10A0000', '1,000,000'],
    property: 'matches the UUID version pattern, rejects arbitrary strings',
  },
  enum: {
    badInputs: ['abc', '', ' '],
    property: 'value is a member of the declared enum, case sensitivity defined',
  },
  email: {
    badInputs: ['abc', '', ' ', '@'],
    property: 'parsable address, rejects missing @ and whitespace',
  },
  url: {
    badInputs: ['abc', '/', 'javascript:alert(1)'],
    property: 'absolute http(s) URL, rejects javascript: and protocol-relative URLs',
  },
  json: {
    badInputs: ['', 'abc', '<script>alert(1)</script>'],
    property: 'parses, round-trips, rejects non-object shapes where an object is required',
  },
  file: {
    badInputs: ['', 'abc', '1,000,000'],
    property:
      'non-empty, size within limit, extension and mime type in the allowlist, content matches the declared mime type',
  },
};

/**
 * Which lifecycle invariants are implied by a field set. Used by the linter to
 * flag invariants the agent probably forgot.
 */
export const IMPLIED_INVARIANT_KINDS: Record<FieldType, InvariantKind[]> = {
  string: ['field'],
  text: ['field'],
  integer: ['field'],
  decimal: ['field', 'money'],
  boolean: ['field'],
  date: ['field'],
  datetime: ['field'],
  uuid: ['field'],
  enum: ['field'],
  email: ['field'],
  url: ['field'],
  json: ['field'],
  file: ['field'],
};
