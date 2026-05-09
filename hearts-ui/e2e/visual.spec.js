import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test.beforeAll(() => {
  fs.mkdirSync('screenshots', { recursive: true });
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
});

async function expectNoHorizontalOverflow(page) {
  const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
  const viewportWidth = page.viewportSize()?.width ?? 375;
  expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 1);
}

test('Auth page renders correctly', async ({ page }) => {
  await expect(page).toHaveTitle(/Hearts/);
  await expect(page.getByRole('heading', { name: /hearts/i })).toBeVisible();
  await expect(page.locator('input[autocomplete="username"]').first()).toBeVisible();
  await expect(page.locator('input[type="password"]').first()).toBeVisible();

  const submitBtn = page.getByRole('button', { name: /enter game|sign in/i });
  await expect(submitBtn).toBeVisible();
  await expect(submitBtn).toBeEnabled();

  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `screenshots/auth-${page.viewportSize()?.width}px.png` });
});

test('Forgot password link visible on auth page', async ({ page }) => {
  await expect(page.getByRole('link', { name: /forgot/i })).toBeVisible();
});

test('Forgot password page renders correctly', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.waitForLoadState('networkidle');

  await expect(page.getByRole('heading', { name: /forgot/i })).toBeVisible();
  await expect(page.locator('input[type="email"]')).toBeVisible();

  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: `screenshots/forgot-password-${page.viewportSize()?.width}px.png`
  });
});

test('Register tab works on auth page', async ({ page }) => {
  await page.getByText(/create account/i).first().click();

  await expect(page.locator('input[autocomplete="name"]')).toBeVisible();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(2);

  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: `screenshots/auth-register-${page.viewportSize()?.width}px.png`
  });
});

test('No horizontal scroll on any public page', async ({ page }) => {
  const publicRoutes = ['/', '/forgot-password'];

  for (const route of publicRoutes) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expectNoHorizontalOverflow(page);
  }
});

async function loginAs(page, username) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.locator('input[autocomplete="username"]').first().fill(username);
  await page.locator('input[type="password"]').first().fill('password123');
  await page.getByRole('button', { name: /enter game|sign in/i }).click();
  await page.waitForURL(/\/lobby/, { timeout: 10_000 });
}

const authE2E = process.env.AUTH_E2E === '1' ? test.describe : test.describe.skip;

authE2E('Authenticated visual pages', () => {
  test('Lobby page renders correctly after login', async ({ page }) => {
    await loginAs(page, 'alice');
    await expect(page).toHaveURL(/\/lobby/);
    await expect(page.getByText(/Alice/)).toBeVisible();
    await expect(page.getByRole('button', { name: /logout/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /create room/i })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `screenshots/lobby-${page.viewportSize()?.width}px.png` });
  });

  test('Room page exposes four player slots after room creation', async ({ page }) => {
    await loginAs(page, 'alice');
    await page.locator('input[placeholder*="Room"]').first().fill("Alice's Room");
    await page.getByRole('button', { name: /create room/i }).click();
    await page.waitForURL(/\/room\//, { timeout: 10_000 });
    await expect(page.locator('[data-testid="player-slot"]')).toHaveCount(4);
    await expect(page.getByText(/HOST/i)).toBeVisible();
    await expect(page.locator('[data-testid="start-game-btn"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `screenshots/room-${page.viewportSize()?.width}px.png` });
  });

  test('Game table renders after starting with bots', async ({ page }) => {
    await loginAs(page, 'alice');
    await page.locator('input[placeholder*="Room"]').first().fill('QA Test Room');
    await page.getByRole('button', { name: /create room/i }).click();
    await page.waitForURL(/\/room\//, { timeout: 10_000 });
    await page.locator('[data-testid="start-game-btn"]').click();
    await page.waitForURL(/\/game\//, { timeout: 15_000 });
    await expect(page.locator('[data-testid="my-hand"] [data-testid="card"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="score-panel"]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `screenshots/game-${page.viewportSize()?.width}px.png`, fullPage: false });
  });

  test('Profile page renders user stats surface', async ({ page }) => {
    await loginAs(page, 'alice');
    await page.goto('/profile/alice');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/alice/i)).toBeVisible();
    await expect(page.locator('.stats-grid, .stats-row, .profile-stats').first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `screenshots/profile-${page.viewportSize()?.width}px.png` });
  });
});
