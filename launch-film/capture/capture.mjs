// Fills the BillFlow demo shop through its own assistant and captures the screens the film uses.
// Run against a local no-cloud dev server: node capture.mjs http://localhost:5174 <outdir>
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5174';
const out = process.argv[3] ?? './shots';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, timezoneId: 'Asia/Kolkata', locale: 'en-IN' });
const page = await ctx.newPage();
const shot = async (name, el) => { await page.waitForTimeout(700); await (el ?? page).screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
const resp = () => page.getByTestId('assistant-response').last();
async function say(text) {
  const input = page.getByTestId('command-input');
  if (!(await input.isVisible())) { await page.goto(base + '/#/'); await page.getByTestId('type-command').click(); }
  await input.fill(text); await input.press('Enter'); await page.waitForTimeout(500);
  console.log('>', text, '→', (await resp().textContent())?.trim());
}
const el = async (name, loc) => { await page.waitForTimeout(600); await loc.first().screenshot({ path: `${out}/el-${name}.png` }); console.log('el', name); };
const dialog = () => page.getByRole('dialog').last();
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); };

await page.goto(base + '/');
await page.evaluate(() => localStorage.clear());
await page.goto(base + '/');
await page.getByTestId('try-demo').click();
await page.waitForTimeout(800);
// English replies read better on screen for the film; the shop keeps Hindi words for products.
await shot('00-home-start');

await say('Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140');
await shot('01-assistant-four-items');
await el('assistant-items', dialog());
await close();
await page.goto(base + '/#/billing');
await shot('01b-billing-items');
await el('bill-items', page.locator('section', { has: page.getByTestId('bill-item') }).last());
await say('cash');
await shot('02-cash-saved');
await close();

await say('atta 10 kilo, doodh 2 litre, biscuit 5 packet');
await say('upi');
await close();
await page.goto(base + '/#/billing');
await shot('03-billing-saved-banner');
await page.getByTestId('open-receipt').click();
await shot('04-receipt');
await el('receipt', dialog());
await close();

await say('chawal 3 kilo, sabun 2');
await say('Ramesh ke khate mein daal do');
await shot('05-confirm-udhaar');
await el('udhaar', page.getByTestId('pending-panel'));
await page.getByTestId('confirm-pending').click();
await page.waitForTimeout(400);
await shot('06-udhaar-done');
await close();

await say('Sunita ne 100 diye');
await shot('07-payment-confirm');
await el('payment', page.getByTestId('pending-panel'));
await say('haan');
await close();

await say('naya product Basmati chawal 120 rupaye kilo stock 40');
await shot('08-new-product');
await el('new-product', page.getByTestId('pending-panel'));
await el('new-product-chat', dialog());
await say('haan');
await close();

await say('chawal 2 kilo');
await shot('09-which-rice');
await say('basmati');
await say('UPI');
await close();

await say('tata namak 2 packet, chai patti 1 packet, aloo 3 kilo, pyaaz 2 kilo');
await say('cash');
await close();
await say('doodh 1 litre, biscuit 3 packet');
await say('Imran ke khate mein likh do');
await say('haan');
await close();

await say('Aaj kitna bika?');
await shot('10-today-summary');
await el('summary-chat', dialog());
await close();

await page.goto(base + '/#/transactions');
await el('day-summary', page.locator('section', { has: page.getByTestId('summary-sales') }).last());
await page.goto(base + '/#/customers');
await el('customers', page.locator('ul', { hasText: 'Ramesh' }).last());
await page.goto(base + '/#/products');
await el('products', page.locator('ul', { hasText: 'Basmati' }).last());
for (const [name, path] of [['11-home', '/#/'], ['12-transactions', '/#/transactions'], ['13-customers', '/#/customers'], ['14-ramesh', '/#/customers/cust_ramesh'], ['15-products', '/#/products'], ['16-billing-empty', '/#/billing']]) {
  await page.goto(base + path); await shot(name);
}
await page.goto(base + '/#/settings');
await page.getByTestId('assistant-knows').scrollIntoViewIfNeeded();
await shot('17-settings-knows');
await page.goto(base + '/#/welcome');
await shot('18-welcome');
await browser.close();
