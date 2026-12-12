import { expect, test, type Page } from '@playwright/test';

/** "Try Demo" walks the three setup screens, all prefilled, then opens the demo shop. */
async function tryDemo(page: Page) {
  await page.getByTestId('try-demo').click();
  await expect(page.getByTestId('demo-setup-note')).toBeVisible();
  await page.getByTestId('language-next').click();
  await expect(page.getByLabel('Shop name')).toHaveValue('Sharma Kirana Store');
  await page.getByTestId('shop-submit').click();
  await expect(page.getByTestId('demo-products')).toBeVisible();
  await page.getByTestId('demo-setup-finish').click();
}

/** Enter the app through the visible "Try Demo" button. */
async function enterDemo(page: Page) {
  await page.goto('/');
  await tryDemo(page);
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
    await expect(page.getByRole('heading', { level: 1, name: /Speak\.\s*Bill\.\s*Done\./ })).toBeVisible();
    await expect(page.getByTestId('try-demo')).toBeVisible();
    await tryDemo(page);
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
    await tryDemo(page);
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    await page.goto('/#/settings');
    await page.getByTestId('settings-welcome').click();
    await expect(page.getByTestId('try-demo')).toBeVisible();
  });

  test('sets up a real shop with empty books, separate from the demo', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('setup-shop').click();

    // Language: native scripts, Telugu chosen.
    await expect(page.getByText('తెలుగు')).toBeVisible();
    await page.getByTestId('lang-te').click();
    await page.getByTestId('language-next').click();

    // Shop setup validates the required fields.
    await page.getByTestId('shop-submit').click();
    await expect(page.getByText('Enter the shop name (2–60 letters).')).toBeVisible();
    await expect(page.getByText('Choose what kind of shop this is.')).toBeVisible();
    await page.getByLabel('Shop name').fill('Lakshmi Kirana');
    await page.getByTestId('shop-category').getByRole('button', { name: 'Kirana / Grocery' }).click();
    await page.getByLabel('Owner’s name').fill('Lakshmi Devi');
    await page.getByLabel('Shop phone (optional)').fill('12345');
    await page.getByTestId('shop-submit').click();
    await expect(page.getByText('Enter a valid 10-digit mobile number.')).toBeVisible();
    await page.getByLabel('Shop phone (optional)').fill('98765 43210');
    await page.getByTestId('shop-submit').click();

    // Last step offers the product list; it can be skipped.
    await expect(page.getByTestId('catalogue-setup')).toBeVisible();
    await page.getByTestId('setup-later').click();

    // Workspace for the new shop: no demo customers, products or sales.
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    await expect(page.getByRole('main').getByText('Lakshmi Kirana').first()).toBeVisible();
    await expect(page.getByTestId('demo-guide')).toHaveCount(0);
    await page.goto('/#/customers');
    await expect(page.getByText('Ramesh')).toHaveCount(0);

    // Products: add one, bill it by voice text at the shop's price, then remove it.
    await page.goto('/#/');
    await page.getByTestId('home-add-products').click();
    await page.getByTestId('setup-manual').click();
    await expect(page.getByText('No products yet')).toBeVisible();
    await page.getByTestId('add-product').click();
    await page.getByLabel('Product name').fill('Sona Masoori Rice');
    await page.getByLabel('Selling price per kg (₹)').fill('60');
    await page.getByLabel('Other names (optional)').fill('chawal, rice');
    await page.getByTestId('save-product').click();
    await expect(page.getByTestId('product-Sona Masoori Rice')).toContainText('₹60');
    await say(page, 'chawal 2 kilo');
    await expect(response(page).last()).toContainText('120');
    await page.keyboard.press('Escape');
    await page.goto('/#/products');
    await page.getByRole('button', { name: 'Edit Sona Masoori Rice' }).click();
    await page.getByRole('button', { name: 'Remove Sona Masoori Rice' }).click();
    await page.getByTestId('confirm-remove-product').click();
    await expect(page.getByText('No products yet')).toBeVisible();

    // Survives a reload, and the demo reset is not offered for a real shop.
    await page.reload();
    await page.goto('/#/settings');
    await expect(page.getByLabel('Shop name')).toHaveValue('Lakshmi Kirana');
    await expect(page.getByTestId('reset-demo')).toHaveCount(0);

    // The demo is a separate shop with its own sample data.
    await page.goto('/#/welcome');
    await tryDemo(page);
    await page.goto('/#/customers');
    await expect(page.getByText('Ramesh').first()).toBeVisible();
  });

  test('imports a product list during setup and asks which rice', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('setup-shop').click();
    await page.getByTestId('lang-hi').click();
    await page.getByTestId('language-next').click();
    await page.getByLabel('Shop name').fill('Sharma Stores');
    await page.getByTestId('shop-category').getByRole('button', { name: 'Kirana / Grocery' }).click();
    await page.getByLabel('Owner’s name').fill('Ravi Sharma');
    await page.getByTestId('shop-submit').click();

    await page.getByTestId('setup-import').click();
    const csv = [
      'Sharma Stores price list,,,',
      'Item Name,MRP (₹),UOM,Opening Stock',
      'Sona Masoori Rice,60,kg,100',
      'Basmati Rice,"1,20",kg,40',
      'Toor Dal,-140,kg,10',
      ',,,',
      'Tata Salt,28,pkt,50',
    ].join('\n');
    await page.getByTestId('import-file').setInputFiles({ name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });

    // Headings are found under the title row and matched to fields.
    const map = page.getByTestId('column-map');
    await expect(map.getByLabel('Import “Item Name” as')).toHaveValue('name');
    await expect(map.getByLabel('Import “MRP (₹)” as')).toHaveValue('price');
    await expect(map.getByLabel('Import “Opening Stock” as')).toHaveValue('stock');
    await page.getByTestId('import-next').click();

    // Exact counts before anything is saved; the bad row says why.
    await expect(page.getByTestId('count-create')).toHaveText('3');
    await expect(page.getByTestId('count-error')).toHaveText('1');
    await expect(page.getByTestId('import-problems')).toContainText('Row 5');
    await expect(page.getByTestId('import-problems')).toContainText('“-140” is negative');
    await page.getByTestId('import-confirm').click();
    await expect(page.getByTestId('import-done')).toContainText('3 new products added');
    await expect(page.getByTestId('download-problems')).toBeVisible();
    await page.getByTestId('import-finish').click();

    // "Chawal" fits both rices: the assistant asks, with the shop's prices.
    await say(page, 'chawal 2 kilo');
    await expect(response(page).last()).toHaveText('Sona Masoori Rice ₹60 ya Basmati Rice ₹120? Kaun sa?');
    await say(page, 'basmati');
    await expect(response(page).last()).toContainText('240');
    await page.keyboard.press('Escape');

    // Products show stock counted from the import.
    await page.goto('/#/products');
    await expect(page.getByTestId('product-Sona Masoori Rice')).toContainText('In stock: 100 kg');
    await expect(page.getByTestId('product-Tata Salt')).toContainText('₹28');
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
    await expect(response(page)).toHaveText('Aaj 670 rupaye ki bikri, 1 bill. Cash 0, UPI 0, naya udhaar 670, udhaar wapasi 200 rupaye.');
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
    await page.getByTestId('add-discount').click();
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

  test('split payment by touch: part cash, rest on udhaar, with the equation shown', async ({ page }) => {
    await enterDemo(page);
    await page.goto('/#/billing');
    await page.getByTestId('product-search').fill('doodh');
    await page.getByRole('option').first().getByRole('button').click();
    await page.getByTestId('add-qty').fill('2');
    await page.getByTestId('add-item').click();
    await expect(page.getByTestId('payable')).toHaveText('₹120');
    await page.getByTestId('save-split').click();
    await page.getByTestId('split-paid').fill('50');
    await page.getByTestId('split-customer').selectOption('cust_sunita');
    await expect(page.getByTestId('split-equation')).toHaveText('₹120 = ₹50 cash + ₹70 Udhaar');
    await page.getByTestId('split-save').click();
    await expect(page.getByTestId('split-confirm-equation')).toHaveText('₹120 = ₹50 cash + ₹70 udhaar');
    await expect(page.getByTestId('split-next')).toHaveText('₹190');
    await page.getByTestId('confirm-pending').click();
    await expect(response(page)).toContainText('50 rupaye cash, 70 rupaye Sunita ke khate mein');
    await page.keyboard.press('Escape');
    await page.goto('/#/customers');
    await page.getByTestId('customer-Sunita').click();
    await expect(page.getByTestId('customer-balance')).toHaveText('₹190');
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
    // No recognition in the browser: with local Whisper running the app tries it and reports the blocked mic; without it, no recognition.
    await expect(page.getByRole('alert')).toContainText(/awaaz pehchanna nahi hai|Mic ki permission band hai/);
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

  test('opens on the landing page, Try Demo is prefilled every time, reset empties the demo', async ({ page }) => {
    await enterDemo(page);
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    // The plain link opens the landing page even for a shop that is set up.
    await page.goto('/');
    await expect(page.getByTestId('try-demo')).toBeVisible();
    await expect(page.getByTestId('back-to-shop')).toBeVisible();
    // Try Demo again: the same prefilled screens, ending in the shop.
    await tryDemo(page);
    await expect(page.getByTestId('mic-hero')).toBeVisible();
    await page.goto('/#/customers');
    await expect(page.getByText('Ramesh').first()).toBeVisible();
    // Reset empties the demo shop: no customers, no products.
    await page.goto('/#/settings');
    await page.getByTestId('reset-demo').click();
    await page.getByTestId('confirm-reset').click();
    await page.goto('/#/customers');
    await expect(page.getByText('Ramesh')).toHaveCount(0);
    await page.goto('/#/products');
    await expect(page.getByTestId('product-Chawal')).toHaveCount(0);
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

  test('on a phone, the shop has a visible way back to the welcome page and back again', async ({ page }) => {
    await enterDemo(page);
    // From any screen, Home is one tap away in the bottom bar; the Welcome button sits at its top.
    await page.goto('/#/customers');
    await page.getByRole('navigation', { name: 'Primary' }).last().getByRole('link', { name: 'Home' }).click();
    await page.getByTestId('home-welcome-top').click();
    await expect(page.getByTestId('try-demo')).toBeVisible();
    await page.getByTestId('back-to-shop').click();
    await expect(page.getByTestId('mic-hero')).toBeVisible();
  });

  test('stage check reports every piece and never blocks typing', async ({ page }) => {
    await enterDemo(page);
    await page.goto('/#/settings');
    await page.getByTestId('stage-run').click();
    const results = page.getByTestId('stage-results');
    await expect(results.locator('li')).toHaveCount(7, { timeout: 15_000 });
    // Saving is the one essential piece; the services may or may not be running on the test machine.
    await expect(page.getByTestId('stage-storage')).toHaveAttribute('data-ok', 'true');
    await say(page, 'daal 2 kilo 180');
    await expect(response(page)).toContainText('180');
  });
});
