import { expect, test } from '@playwright/test';

/**
 * The order form must work when the app is opened over a plain-HTTP LAN/WSL
 * address (a non-secure context), not only on localhost. There
 * `crypto.randomUUID` is undefined, which previously crashed hydration and
 * left the whole page unclickable.
 *
 * Run against the dev server (credentials are never committed):
 *
 *   E2E_EMAIL=... E2E_PASSWORD=... \
 *   BASE_URL=http://$(hostname -I | awk '{print $1}'):3000 \
 *   npx playwright test tests/e2e/order-form-insecure.spec.ts
 */

const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;

test.describe('New order form — non-secure context', () => {
  test.skip(
    !EMAIL || !PASSWORD,
    'Set E2E_EMAIL and E2E_PASSWORD to run authenticated order-form tests.'
  );

  test.beforeEach(async ({ context, baseURL }) => {
    const base = baseURL ?? 'http://localhost:3001';
    const loginUrl = new URL('/api/auth/login', base).toString();

    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });

    expect(response.status, `login failed at ${loginUrl}`).toBe(200);

    const cookie = (response.headers.get('set-cookie') ?? '').match(/nuxt-session=([^;]+)/)?.[1];
    expect(cookie, 'login did not return a nuxt-session cookie').toBeTruthy();

    await context.addCookies([
      { name: 'nuxt-session', value: cookie as string, url: base },
    ]);
  });

  test('hydrates and every toggle responds', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/orders/new');
    await expect(page.getByRole('heading', { name: 'New manual order' })).toBeVisible();

    // The server HTML is rendered before Vue attaches, and a click on that inert
    // markup is silently dropped. Wait for the client app, otherwise this test
    // would fail for a reason unrelated to the secure-context bug.
    await page.waitForFunction(
      () => Boolean((document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null)?.__vue_app__),
      undefined,
      { timeout: 30_000 }
    );

    test.info().annotations.push({
      type: 'secure-context',
      description: String(await page.evaluate(() => window.isSecureContext)),
    });

    // Customer
    await page.getByRole('button', { name: 'Existing customer', exact: true }).click();
    await expect(page.getByPlaceholder(/Search customer by name/)).toBeVisible();

    await page.getByRole('button', { name: 'New customer', exact: true }).click();
    await expect(page.getByPlaceholder('Amaka Obi')).toBeVisible();

    // Fulfilment
    await page.getByRole('button', { name: 'Delivery', exact: true }).click();
    await expect(page.getByPlaceholder('12 Allen Avenue')).toBeVisible();

    await page.getByRole('button', { name: 'Pickup', exact: true }).click();
    await expect(page.getByText(/The customer collects the order/)).toBeVisible();

    // Payment
    await page.getByRole('button', { name: 'Save as draft', exact: true }).click();
    await expect(page.getByText(/Draft orders do not move stock/)).toBeVisible();

    await page.getByRole('button', { name: 'Paid — cash or manual', exact: true }).click();
    await expect(page.getByPlaceholder('Leave blank to generate one')).toBeVisible();

    expect(pageErrors, 'uncaught client errors during hydration or interaction').toEqual([]);
  });
});
