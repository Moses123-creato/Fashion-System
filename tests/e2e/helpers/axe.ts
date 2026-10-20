/**
 * Accessibility helper.
 *
 * The rule from `contracts/layers.md`:
 *
 *   "Zero violations of `serious` or `critical` impact. Everything else is a
 *    separate backlog issue, not a test failure — otherwise the suite becomes
 *    noise and gets ignored."
 *
 * So this helper **fails** on serious/critical and **reports** the rest. A
 * suite that fails on every minor contrast problem is a suite that gets
 * switched off.
 *
 * ⚠️ The axe rule is derived from `web[]` in the manifest — every screen with
 * `a11y !== false` is swept.
 */

import AxeBuilder from '@axe-core/playwright';
import type { Page, TestInfo } from '@playwright/test';
import { manifest } from '../../../testkit.manifest.ts';

/** Impact levels that fail a test. */
const BLOCKING = new Set(['serious', 'critical']);

/** The screens the manifest says must be swept. */
export function a11yRoutes(): { path: string; name: string }[] {
  return manifest.web
    .filter((route) => route.a11y !== false)
    .map((route) => ({ path: route.path, name: route.name }));
}

export interface AxeResult {
  violations: unknown[];
  blocking: number;
  nonBlocking: number;
}

/**
 * Run axe against the current page.
 *
 * @returns the violation list and how many of them are blocking.
 */
export async function analyse(page: Page): Promise<AxeResult> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const violations = results.violations as any[];
  const blocking = violations.filter((v) => BLOCKING.has(v.impact)).length;

  return {
    violations,
    blocking,
    nonBlocking: violations.length - blocking,
  };
}

/**
 * Assert a page has no serious or critical accessibility violations.
 *
 * Non-blocking violations are attached to the test report so they are tracked
 * without turning the suite red.
 */
export async function expectNoSeriousViolations(page: Page, testInfo: TestInfo) {
  const { violations, blocking, nonBlocking } = await analyse(page);

  if (nonBlocking > 0) {
    await testInfo.attach('a11y-minor-violations', {
      body: JSON.stringify(
        violations.filter((v: any) => !BLOCKING.has(v.impact)),
        null,
        2
      ),
      contentType: 'application/json',
    });
  }

  if (blocking > 0) {
    const detail = violations
      .filter((v: any) => BLOCKING.has(v.impact))
      .map(
        (v: any) =>
          `• [${v.impact}] ${v.id} — ${v.help}\n  ${v.nodes.length} node(s): ${v.nodes
            .slice(0, 3)
            .map((n: any) => n.target.join(' '))
            .join(', ')}`
      )
      .join('\n');

    throw new Error(
      `${blocking} serious/critical accessibility violation(s) on "${page.url()}":\n${detail}`
    );
  }
}
