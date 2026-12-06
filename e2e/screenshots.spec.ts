import { test } from '@playwright/test';

/** Regenerates README screenshots: SCREENSHOTS=1 npx playwright test screenshots */
test.skip(!process.env.SCREENSHOTS, 'screenshots only on demand');

test('capture README screenshots', async ({ page }) => {
  const shot = (name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });
  await page.goto('/');
  await shot('onboarding');
  await page.getByTestId('try-demo').click();
  await page.getByTestId('language-next').click();
  await page.getByTestId('shop-submit').click();
  await page.getByTestId('demo-setup-finish').click();
  await page.evaluate(() => document.fonts.ready);
  await shot('home');
  await page.getByTestId('type-command').click();
  const input = page.getByTestId('command-input');
  for (const t of ['Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140', 'Cheeni hata do', 'Chawal 6 kilo kar do', 'Das rupaye kam karo']) {
    await input.fill(t);
    await input.press('Enter');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1800); // let the highlight and sheet animations settle
  await shot('billing');
  await page.getByTestId('save-credit').click();
  await page.getByTestId('customer-picker').getByRole('button', { name: /Ramesh/ }).click();
  await page.getByTestId('confirm-pending').waitFor();
  await page.waitForTimeout(600);
  await shot('confirm-udhaar');
  await page.getByTestId('confirm-pending').click();
  await page.keyboard.press('Escape');
  await page.goto('/#/customers/cust_ramesh');
  await shot('customer');
  await page.goto('/#/transactions');
  await shot('transactions');
});
