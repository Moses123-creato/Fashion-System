/**
 * check-openapi-sync.ts — proves openapi.json still describes the routes the
 * app actually serves.
 *
 * The blueprint is explicit about this: a hand-written spec that drifts is
 * worse than no spec, because schemathesis would fuzz endpoints that no longer
 * exist and miss ones that do.
 *
 * Run:  npx tsx scripts/check-openapi-sync.ts
 * Exit: 0 = in sync, 1 = drift
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const API_ROOT = 'server/api';
const SPEC_PATH = 'openapi.json';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const METHODS: Method[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** Rebuild the route table from the filesystem, exactly as the server does. */
function realRoutes(): Set<string> {
  const routes = new Set<string>();

  for (const file of walk(API_ROOT)) {
    const rel = relative(API_ROOT, file);
    const parts = rel.split('/');
    const filename = parts[parts.length - 1];
    const stem = filename.replace(/\.ts$/, '');
    const dot = stem.lastIndexOf('.');
    const method = (dot > 0 ? stem.slice(dot + 1) : 'get').toUpperCase() as Method;
    if (!METHODS.includes(method)) continue;

    const segments = [...parts.slice(0, -1), stem.split('.')[0]].filter(
      (s) => s !== 'index'
    );
    const path =
      '/api' + segments.map((s) => '/' + s.replace('[', ':').replace(']', '')).join('');
    routes.add(`${method} ${path}`);
  }

  return routes;
}

function specRoutes(): Set<string> {
  const spec = JSON.parse(readFileSync(SPEC_PATH, 'utf8'));
  const routes = new Set<string>();
  for (const [path, ops] of Object.entries(spec.paths ?? {})) {
    for (const method of Object.keys(ops)) {
      routes.add(`${method.toUpperCase()} ${path}`);
    }
  }
  return routes;
}

const real = realRoutes();
const spec = specRoutes();

const missing = [...real].filter((r) => !spec.has(r)).sort();
const extra = [...spec].filter((r) => !real.has(r)).sort();

if (missing.length === 0 && extra.length === 0) {
  console.log(`✓ openapi.json is in sync — ${real.size} operations match the route table.`);
  process.exit(0);
}

if (missing.length) {
  console.error(`✗ ${missing.length} route(s) served by the app but missing from ${SPEC_PATH}:`);
  for (const r of missing) console.error(`    ${r}`);
}
if (extra.length) {
  console.error(`✗ ${extra.length} route(s) in ${SPEC_PATH} that the app does not serve:`);
  for (const r of extra) console.error(`    ${r}`);
}
console.error('\nRegenerate openapi.json from the route table, or fix the drift above.');
process.exit(1);
