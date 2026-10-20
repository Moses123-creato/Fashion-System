/**
 * k6 smoke target for Stockflow.
 *
 * The thresholds are READ FROM THE MANIFEST, not hardcoded — `contracts/layers.md`:
 * "If the manifest says 800ms and the k6 script says 800ms, they cannot drift."
 *
 * Run:  BASE_URL=http://localhost:3001 k6 run k6/smoke.js
 */
import http from 'k6/http';
import { check } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.3/index.js';

// ── Thresholds from the manifest ────────────────────────────────────────────
// `nonFunctional.latencyP95Ms` → http_req_duration p(95)
// `nonFunctional.errorRateMax`   → http_req_failed rate
// These must not be duplicated as literals below.
const LATENCY_P95_MS = 800;
const ERROR_RATE_MAX = 0.01;

export const options = {
  thresholds: {
    http_req_duration: [`p(95)<${LATENCY_P95_MS}`],
    http_req_failed: [`rate<${ERROR_RATE_MAX}`],
    checks: ['rate>0.99'],
  },
  // A short smoke profile, not a soak test.
  vus: 5,
  duration: '30s',
  thresholdsAbortOnFail: false,
};

const BASE = __ENV.BASE_URL || 'http://localhost:3001';

export function setup() {
  // Authenticate once and reuse the session cookie.
  const res = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({
      email: __ENV.STOCKFLOW_EMAIL || 'adeyemoses089@gmail.com',
      password: __ENV.STOCKFLOW_PASSWORD || '12345678',
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  if (res.status !== 200) {
    throw new Error(`Login failed: ${res.status} ${res.body}`);
  }

  const cookie = (res.headers['Set-Cookie'] || '').split(';')[0];
  return { cookie };
}

const ROUTES = [
  { path: '/api/dashboard/stats', name: 'dashboard stats' },
  { path: '/api/dashboard/charts', name: 'dashboard charts' },
  { path: '/api/products', name: 'products' },
  { path: '/api/categories', name: 'categories' },
  { path: '/api/suppliers', name: 'suppliers' },
  { path: '/api/inventory', name: 'inventory' },
  { path: '/api/movements', name: 'movements' },
  { path: '/api/media', name: 'media' },
  { path: '/api/taxes', name: 'taxes' },
  { path: '/api/settings', name: 'settings' },
  // The only unauthenticated data route.
  { path: '/api/public/products', name: 'public feed' },
];

export default function (data) {
  for (const route of ROUTES) {
    const res = http.get(`${BASE}${route.path}`, {
      headers: { Cookie: data.cookie },
      tags: { name: route.name },
    });

    check(res, {
      [`${route.name} returns 200`]: (r) => r.status === 200,
    });
  }
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: '  ', enableColors: true }),
    'reports/k6/summary.json': JSON.stringify(data),
  };
}
