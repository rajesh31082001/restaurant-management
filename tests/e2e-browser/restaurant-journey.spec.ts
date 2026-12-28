import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API_URL = `http://127.0.0.1:${process.env.PW_API_PORT ?? '3000'}/api/v1`;
const CUSTOMER_URL = `http://127.0.0.1:${process.env.PW_CUSTOMER_PORT ?? '5173'}`;
const ADMIN_URL = `http://127.0.0.1:${process.env.PW_ADMIN_PORT ?? '5174'}`;

test.describe('Phase 14 End-to-End Browser Journeys', () => {
  const runId = randomUUID().slice(0, 8);
  const ownerEmail = `pw-owner-${runId}@example.com`;
  const ownerPassword = 'PlaywrightPass#123';
  const restaurantName = `Playwright Diner ${runId}`;

  let ownerToken: string;
  let restaurantId: string;
  let branchId: string;
  let qrToken: string;
  let deliveryToken: string;

  test.beforeAll(async ({ request }) => {
    const reg = await request.post(`${API_URL}/auth/register-restaurant`, {
      data: {
        name: 'Playwright Owner',
        email: ownerEmail,
        password: ownerPassword,
        restaurantName,
        branchName: 'Main Branch',
        branchCode: `PW-${runId.slice(0, 4).toUpperCase()}`,
      },
    });
    expect(reg.status()).toBe(201);
    const regBody = await reg.json();
    ownerToken = regBody.tokens.accessToken;
    restaurantId = regBody.restaurant.id;
    branchId = regBody.branch.id;

    // Populate multi-cuisine menu & configure Merchant UPI
    const menuRes = await request.post(
      `${API_URL}/restaurants/${restaurantId}/menu/templates/multi-cuisine`,
      {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: {},
      },
    );
    expect(menuRes.status()).toBe(201);

    const settingsRes = await request.patch(
      `${API_URL}/restaurants/${restaurantId}`,
      {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: { settings: { upiVpa: 'playwright@okaxis', upiPayeeName: restaurantName } },
      },
    );
    expect(settingsRes.status()).toBe(200);

    const tableRes = await request.post(
      `${API_URL}/branches/${branchId}/tables`,
      {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: { tableNumber: 'PW-01', capacity: 4, generateQr: true },
      },
    );
    expect(tableRes.status()).toBe(201);
    const tableBody = await tableRes.json();

    const qrRes = await request.get(
      `${API_URL}/branches/${branchId}/tables/${tableBody.id}/qr`,
      {
        headers: { Authorization: `Bearer ${ownerToken}` },
      },
    );
    expect(qrRes.status()).toBe(200);
    const qrBody = await qrRes.json();
    qrToken = qrBody.token;

    const branchRes = await request.get(`${API_URL}/branches/${branchId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(branchRes.status()).toBe(200);
    deliveryToken = (await branchRes.json()).deliveryToken;
  });

  test('customer completes QR menu browsing & order placement on mobile phone viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${CUSTOMER_URL}/t/${qrToken}`);

    await expect(page.getByRole('heading', { name: restaurantName })).toBeVisible();
    await expect(page.getByText('Crispy Chilli Paneer')).toBeVisible();

    // Ensure no unintended horizontal overflow on 390px phone viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Select a dish and add to cart
    await page.getByRole('button', { name: 'Add Crispy Chilli Paneer' }).click();
    await page.getByRole('button', { name: /Add to Cart/i }).click();

    // Open cart sheet & place order
    await page.getByRole('button', { name: /View Cart & Order/i }).click();
    await page.getByLabel('WhatsApp Number *').fill('+919876501234');
    await page.getByRole('button', { name: /Place (Dine-In |Delivery )?Order/i }).click();

    // Order tracking view activates automatically with placed order visible
    await expect(page.getByText(/Orders \(1\)/)).toBeVisible();
    await expect(page.getByText('Crispy Chilli Paneer').first()).toBeVisible();
  });

  test('owner logs in with password preview, collapses sidebar, and verifies desktop + mobile admin views', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${ADMIN_URL}/login`);

    const passwordInput = page.getByRole('textbox', { name: 'Password' });
    await passwordInput.fill(ownerPassword);
    await expect(passwordInput).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');

    await page.getByLabel('Staff Email').fill(ownerEmail);
    await page.getByRole('button', { name: 'Sign In' }).click();

    // Lands in workspace and loads Waiter/Overview + live sidebar
    await expect(page.getByText('Workspace', { exact: true })).toBeVisible();

    // Test collapsible desktop sidebar toggle
    await page.getByRole('button', { name: 'Collapse sidebar' }).first().click();
    await expect(page.getByText('Workspace', { exact: true })).not.toBeVisible();
    await page.getByRole('button', { name: 'Expand sidebar' }).first().click();
    await expect(page.getByText('Workspace', { exact: true })).toBeVisible();

    // Verify customer's mobile order arrived on Orders / Floor view
    await page.getByRole('link', { name: 'Orders', exact: true }).click();
    await expect(page.getByText('PW-01').first()).toBeVisible();

    // Navigate to Menu Builder and verify seeded dishes
    await page.getByRole('link', { name: 'Menu Builder', exact: true }).click();
    await expect(page.getByText('Crispy Chilli Paneer')).toBeVisible();

    // Navigate to Settings & Staff and verify saved Merchant UPI VPA badge & Location Map
    await page.getByRole('link', { name: 'Settings & Staff', exact: true }).click();
    await expect(page.getByText('playwright@okaxis').first()).toBeVisible();
    await expect(
      page.getByText(/Branch Location & Delivery Geofence Map/i),
    ).toBeVisible();
    await expect(
      page.getByText(/Google Maps \/ Public Delivery Order Link/i),
    ).toBeVisible();

    // Switch to phone viewport and confirm mobile top bar + drawer work cleanly without overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const openDrawer = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(openDrawer).toBeVisible();
    const adminOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(adminOverflow).toBe(false);
  });

  test('customer places a standalone delivery order via Google Maps delivery link without occupying any table', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${CUSTOMER_URL}/d/${deliveryToken}`);

    await expect(page.getByText('Home Delivery Storefront')).toBeVisible();
    await page.getByRole('button', { name: 'Add Crispy Chilli Paneer' }).click();
    await page.getByRole('button', { name: /Add to Cart/i }).click();

    await page.getByRole('button', { name: /Checkout Delivery/i }).click();
    await page.getByLabel('Delivery Address *').fill('25 Park Mansions, Kolkata 700016');
    await page.getByLabel('WhatsApp Number *').fill('+919876509988');
    await page.getByRole('button', { name: 'Place Delivery Order' }).click();

    await expect(page.getByText(/My Delivery \(1\)/)).toBeVisible();
    await expect(page.getByText(/25 Park Mansions, Kolkata 700016/)).toBeVisible();
  });
});
