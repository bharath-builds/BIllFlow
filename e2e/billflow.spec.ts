import { expect, test, type Page } from '@playwright/test';

/** Enter the app through the visible "Try Demo" button. */
async function enterDemo(page: Page) {
  await page.goto('/');
  await page.getByTestId('try-demo').click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** Type a command into the assistant's text input (text fallback, same parser as voice). */
async function say(page: Page, text: string) {
  const input = page.getByTestId('command-input');
  if (!(await input.isVisible())) {
    await page.goto('/#/');
    await page.getByTestId('type-command').click();
  }
  await input.fill(text);
  await input.press('Enter');
}

const response = (page: Page) => page.getByTestId('assistant-response');

test.describe('BillFlow', () => {
  test('opens on onboarding and enters the demo', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Speak. Bill.')).toBeVisible();
    await expect(page.getByTestId('try-demo')).toBeVisible();
    await page.getByTestId('try-demo').click();
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Voice billing' }).getByText('Tap and speak')).toBeVisible();
    await expect(page.getByTestId('demo-guide')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary' }).last()).toBeVisible();
  });

  test('can return to the welcome homepage after clicking Try Demo', async ({ page }) => {
    await enterDemo(page);
    await expect(page.getByTestId('mic-hero')).toBeVisible();

    // Browser Back returns to the welcome homepage.
    await page.goBack();
    await expect(page.getByTestId('try-demo')).toBeVisible();
    await expect(page.getByTestId('back-to-shop')).toBeVisible();

    // Return to shop, then use the Home "Welcome page" link.
    await page.getByTestId('back-to-shop').click();
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    await page.getByTestId('home-welcome').click();
    await expect(page.getByTestId('try-demo')).toBeVisible();

    // Re-enter demo, then return via Settings.
    await page.getByTestId('try-demo').click();
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    await page.goto('/#/settings');
    await page.getByTestId('settings-welcome').click();
    await expect(page.getByTestId('try-demo')).toBeVisible();
  });

  test('completes the full voice billing journey with exact amounts', async ({ page }) => {
    await enterDemo(page);
    await say(page, 'Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140');
    await expect(response(page)).toHaveText('Chaar items added. Total 665 rupaye.');
    await expect(page.getByTestId('payable')).toHaveText('₹665');
    await expect(page.getByTestId('bill-item')).toHaveCount(4);

    await say(page, 'Cheeni hata do');
    await expect(page.getByTestId('payable')).toHaveText('₹620');
    await say(page, 'Chawal 6 kilo kar do');
    await expect(page.getByTestId('payable')).toHaveText('₹680');
    await say(page, 'Das rupaye kam karo');
    await expect(page.getByTestId('payable')).toHaveText('₹670');

    await say(page, 'Ramesh ke khate mein daal do');
    await expect(page.getByTestId('credit-prev')).toHaveText('₹250');
    await expect(page.getByTestId('credit-bill')).toHaveText('₹670');
    await expect(page.getByTestId('credit-next')).toHaveText('₹920');
    await page.getByTestId('confirm-pending').click();
    await expect(response(page)).toHaveText('Ramesh ke khate mein 670 rupaye jode. Total baaki 920 rupaye.');
    await expect(page.getByTestId('payable')).toHaveText('₹0');

    await say(page, 'Ramesh ka kitna baaki hai?');
    await expect(response(page)).toHaveText('Ramesh ka 920 rupaye baaki hai.');
    await expect(page.getByTestId('customer-balance')).toHaveText('₹920');

    await say(page, 'Ramesh ne 200 diye');
    await expect(page.getByTestId('payment-next')).toHaveText('₹720');
    await say(page, 'haan');
    await expect(response(page)).toHaveText('200 rupaye received. Ramesh ka 720 rupaye baaki hai.');
    await expect(page.getByTestId('customer-balance')).toHaveText('₹720');

    await say(page, 'Ramesh ko yaad dilao');
    await expect(page.getByTestId('reminder-text')).toHaveValue(/Namaste Ramesh ji, aapke khate mein ₹720 baaki hain/);
    await expect(page.getByTestId('open-whatsapp')).toHaveAttribute('href', /^https:\/\/wa\.me\/919876543210\?text=Namaste%20Ramesh/);
    await page.getByTestId('reminder').getByRole('button', { name: 'Close' }).click();

    await say(page, 'Aaj kitna bika?');
    await expect(response(page)).toHaveText('Aaj 670 rupaye ki bikri, 1 bill. Cash mila 200 rupaye.');
    await expect(page.getByTestId('summary-sales')).toHaveText('₹670');
    await expect(page.getByTestId('summary-cash')).toHaveText('₹200');
    await expect(page.getByTestId('summary-repayments')).toHaveText('₹200');
  });

  test('saves a cash bill built manually', async ({ page }) => {
    await enterDemo(page);
    await page.goto('/#/billing');
    await page.getByTestId('product-search').fill('atta');
    await page.getByRole('option').first().getByRole('button').click();
    await page.getByTestId('add-qty').fill('3');
    await page.getByTestId('add-item').click();
    await expect(page.getByTestId('payable')).toHaveText('₹120');
    await page.getByTestId('discount-input').fill('20');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('payable')).toHaveText('₹100');
    await page.getByTestId('save-cash').click();
    await expect(page.getByTestId('payable')).toHaveText('₹0');
    await page.goto('/#/');
    await expect(page.getByTestId('today-sales')).toHaveText('₹100');
    await expect(page.getByTestId('today-cash')).toHaveText('₹100');
  });

  test('saves a credit bill through the customer picker and records a repayment manually', async ({ page }) => {
    await enterDemo(page);
    await page.goto('/#/billing');
    await page.getByTestId('product-search').fill('doodh');
    await page.getByRole('option').first().getByRole('button').click();
    await page.getByTestId('add-qty').fill('2');
    await page.getByTestId('add-item').click();
    await expect(page.getByTestId('payable')).toHaveText('₹120');
    await page.getByTestId('save-credit').click();
    await page.getByTestId('customer-picker').getByRole('button', { name: /Sunita/ }).click();
    await expect(page.getByTestId('credit-next')).toHaveText('₹240');
    await page.getByTestId('confirm-pending').click();
    await expect(response(page)).toContainText('Sunita ke khate mein 120 rupaye jode');
    await page.keyboard.press('Escape');

    await page.goto('/#/customers');
    await page.getByTestId('customer-Sunita').click();
    await expect(page.getByTestId('customer-balance')).toHaveText('₹240');
    await page.getByTestId('pay-amount').fill('40');
    await page.getByTestId('record-payment').click();
    await page.getByTestId('confirm-pending').click();
    await expect(page.getByTestId('customer-balance')).toHaveText('₹200');
  });

  test('keeps records after a refresh', async ({ page }) => {
    await enterDemo(page);
    await say(page, 'Daal 2 kilo 180');
    await say(page, 'Ramesh ke khate mein daal do');
    await say(page, 'haan');
    await expect(response(page)).toContainText('Total baaki 430 rupaye');
    await say(page, 'chawal 1 kilo');
    await page.reload();
    await page.goto('/#/customers/cust_ramesh');
    await expect(page.getByTestId('customer-balance')).toHaveText('₹430');
    await page.goto('/#/billing');
    await expect(page.getByTestId('payable')).toHaveText('₹60');
  });

  test('works without microphone permission or speech recognition', async ({ browser }) => {
    const context = await browser.newContext({ permissions: [] });
    await context.addInitScript(() => {
      // Simulate a browser with no speech recognition and a blocked microphone.
      Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
      Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    });
    const page = await context.newPage();
    await enterDemo(page);
    await page.getByTestId('mic-hero').click();
    await expect(page.getByRole('alert')).toContainText('does not support speech recognition');
    await page.getByTestId('command-input').fill('Ramesh ka kitna baaki hai?');
    await page.getByTestId('command-input').press('Enter');
    await expect(page.getByTestId('assistant-response')).toHaveText('Ramesh ka 250 rupaye baaki hai.');
    await context.close();
  });

  test('guided demo chips run through the real parser', async ({ page }) => {
    await enterDemo(page);
    await page.getByTestId('demo-step-0').click();
    await expect(page.getByTestId('assistant-response')).toHaveText('Chaar items added. Total 665 rupaye.');
    await expect(page.getByText('Demo command · text simulation')).toBeVisible();
    await page.getByTestId('demo-next').click();
    await expect(page.getByTestId('payable')).toHaveText('₹620');
  });

  test('reset demo data asks for confirmation', async ({ page }) => {
    await enterDemo(page);
    await say(page, 'daal 2 kilo 180');
    await say(page, 'cash');
    await expect(response(page)).toContainText('Cash bill save ho gaya');
    await page.keyboard.press('Escape');
    await page.goto('/#/settings');
    await page.getByTestId('reset-demo').click();
    await page.getByTestId('confirm-reset').click();
    await page.goto('/#/');
    await expect(page.getByTestId('today-sales')).toHaveText('₹0');
  });
});
