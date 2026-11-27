import { expect, test } from '@playwright/test';

test.describe('VIT NSS EXC Attendance System — E2E Suite', () => {
  test('renders editorial landing page hero, preview, legal links, and zero horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /Your NSS journey\./i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Student Sign In/i })).toBeVisible();
    await expect(page.getByText(/Illustrative interface preview/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /Terms of Service/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Privacy Policy/i })).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('renders dedicated Administrator Sign In, Terms of Service, and Privacy Policy pages', async ({
    page,
  }) => {
    await page.goto('/admin/login');
    await expect(page.getByRole('heading', { name: /Administrator Sign In/i })).toBeVisible();

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: /Terms of Service/i })).toBeVisible();
    await expect(page.getByText(/DRAFT - REQUIRES INSTITUTIONAL REVIEW/i).first()).toBeVisible();

    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: /Privacy Policy/i })).toBeVisible();
    await expect(page.getByText(/DRAFT - REQUIRES INSTITUTIONAL REVIEW/i).first()).toBeVisible();
  });

  test('redirects unauthenticated visitors away from protected student and admin routes', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login$/);
  });
});
