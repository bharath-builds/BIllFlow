import { expect, test, type Page } from '@playwright/test';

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

/** A new English shop with one product, added by hand. */
async function newShop(page: Page) {
  await page.goto('/');
  await page.getByTestId('setup-shop').click();
  await page.getByTestId('lang-en').click();
  await page.getByTestId('language-next').click();
  await page.getByLabel('Shop name').fill('Lakshmi Stores');
  await page.getByTestId('shop-category').getByRole('button', { name: 'Kirana / Grocery' }).click();
  await page.getByLabel('Owner’s name').fill('Lakshmi Devi');
  await page.getByTestId('shop-submit').click();
  await page.getByTestId('setup-manual').click();
  await page.getByTestId('add-product').click();
  await page.getByLabel('Product name').fill('Sona Masoori Rice');
  await page.getByLabel('Selling price per kg (₹)').fill('60');
  await page.getByTestId('save-product').click();
  await expect(page.getByTestId('product-Sona Masoori Rice')).toContainText('₹60');
  await page.goto('/#/');
}

test.describe('Phases 5–9', () => {
  test('guided first bill: add an item, pay by UPI, see the receipt', async ({ page }) => {
    await newShop(page);
    const card = page.getByTestId('first-bill');
    await expect(card).toContainText('Make your first real bill');
    await expect(card).toContainText('Sona Masoori Rice 1 kilo');
    await card.getByTestId('first-bill-try').click();
    await page.keyboard.press('Escape');
    await page.goto('/#/billing');
    await expect(page.getByTestId('payable')).toHaveText('₹60');
    await page.getByTestId('save-upi').click();
    await expect(page.getByTestId('bill-saved')).toBeVisible();
    await page.getByTestId('open-receipt').click();
    const receipt = page.getByTestId('receipt-text');
    await expect(receipt).toContainText('Lakshmi Stores');
    await expect(receipt).toContainText('Sona Masoori Rice');
    await expect(receipt).toContainText('UPI');
    await expect(page.getByTestId('receipt-whatsapp')).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/);
    await page.keyboard.press('Escape');

    // Home: the guide shows it is done; the day's UPI sale is not counted as cash.
    await page.goto('/#/');
    await expect(page.getByTestId('first-bill')).toContainText('your first bill is saved');
    await expect(page.getByTestId('today-sales')).toHaveText('₹60');
    await expect(page.getByTestId('today-cash')).toHaveText('₹0');

    // Transactions offer the receipt again.
    await page.goto('/#/transactions');
    await page.getByRole('button', { name: /Show items of Bill #1/ }).click();
    await page.getByTestId('tx-receipt').click();
    await expect(page.getByTestId('receipt-text')).toContainText('₹60');
  });

  test('what the assistant knows: teach a name, use it, forget it', async ({ page }) => {
    await newShop(page);
    await page.goto('/#/settings');
    const knows = page.getByTestId('assistant-knows');
    await knows.getByTestId('teach-add').click();
    await page.getByTestId('teach-kind').selectOption('product_name');
    await page.getByTestId('teach-target').selectOption({ label: 'Sona Masoori Rice' });
    await page.getByTestId('teach-phrase').fill('lambu');
    await page.getByTestId('teach-save').click();
    await expect(knows.getByTestId('learned-row')).toContainText('lambu');

    await say(page, 'lambu 2 kg');
    await expect(response(page).last()).toContainText('120');
    await page.keyboard.press('Escape');

    await page.goto('/#/settings');
    await page.getByTestId('forget-learned').click();
    await page.getByTestId('confirm-forget').click();
    await expect(page.getByTestId('learned-row')).toHaveCount(0);

    await page.goto('/#/billing');
    await say(page, 'lambu 2 kg');
    await expect(response(page).last()).not.toContainText('Sona Masoori Rice 2');
  });

  test('local AI and speech settings say what is not running', async ({ page }) => {
    await newShop(page);
    await page.goto('/#/settings');
    await expect(page.getByText(/Ollama|local AI/i).first()).toBeVisible();
  });
});
