import { expect, test, type Page } from '@playwright/test';

const languages = [
  { code: 'hi', locale: 'hi-IN', first: 'दाल', next: 'दाल दो किलो' },
  { code: 'te', locale: 'te-IN', first: 'పప్పు', next: 'పప్పు రెండు కిలోలు' },
  { code: 'ta', locale: 'ta-IN', first: 'பருப்பு', next: 'பருப்பு இரண்டு கிலோ' },
  { code: 'mr', locale: 'mr-IN', first: 'डाळ', next: 'डाळ दोन किलो' },
  { code: 'bn', locale: 'bn-IN', first: 'ডাল', next: 'ডাল দুই কিলো' },
  { code: 'en', locale: 'en-IN', first: 'lentils', next: 'two kilos of lentils' },
];

async function enterDemo(page: Page, lang: string) {
  await page.addInitScript(() => {
    localStorage.setItem('billflow:device', JSON.stringify({
      stt: { indic: false }, voice: { conversation: false, conversationChosen: true },
      tts: { natural: false, naturalChosen: true },
    }));
    class Recognition {
      lang = '';
      onstart: (() => void) | null = null;
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        document.documentElement.dataset.recognitionLocale = this.lang;
        window.addEventListener('test-speech', (event) => {
          const text = (event as CustomEvent<string>).detail;
          this.onresult?.({ results: [Object.assign([{ transcript: text, confidence: 0.95 }], { isFinal: false })] });
        });
        this.onstart?.();
      }
      stop() { this.onend?.(); }
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition });
  });
  await page.goto('/');
  await page.getByTestId('try-demo').click();
  await page.getByTestId(`lang-${lang}`).click();
  await page.getByTestId('language-next').click();
  await page.getByTestId('shop-submit').click();
  await page.getByTestId('demo-setup-finish').click();
}

for (const lang of languages) {
  test(`shows live ${lang.code} words in the selected language before speech ends`, async ({ page }) => {
    await enterDemo(page, lang.code);
    const clockStart = Date.now();
    await page.clock.install({ time: clockStart });
    await page.clock.pauseAt(clockStart + 1000);
    await page.getByTestId('mic-hero').click();
    await expect(page.locator('html')).toHaveAttribute('data-recognition-locale', lang.locale);
    await page.evaluate((text) => window.dispatchEvent(new CustomEvent('test-speech', { detail: text })), lang.first);
    await expect(page.getByTestId('interim')).toHaveText(lang.first);
    await expect(page.getByTestId('interim')).toHaveAttribute('lang', lang.code);
    await expect(page.getByTestId('assistant-response')).toHaveCount(0);
    await page.evaluate((text) => window.dispatchEvent(new CustomEvent('test-speech', { detail: text })), lang.next);
    await expect(page.getByTestId('interim')).toHaveText(lang.next);
    await expect(page.getByTestId('assistant').getByRole('button', { name: 'Stop listening' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('assistant-response')).toHaveCount(0);
    await page.getByRole('button', { name: 'Done speaking' }).click();
    await expect(page.getByTestId('assistant').getByText(lang.next, { exact: true })).toBeVisible();
    await expect(page.getByTestId('assistant-response')).toBeVisible();
  });
}

test('keeps Telugu selected when reopening the demo instead of resetting to Hindi', async ({ page }) => {
  await enterDemo(page, 'te');
  await page.goto('/#/welcome');
  await page.getByTestId('try-demo').click();
  await expect(page.getByTestId('lang-te')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('lang-hi')).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('language-next').click();
  await page.getByTestId('shop-submit').click();
  await page.getByTestId('demo-setup-finish').click();
  await page.getByTestId('mic-hero').click();
  await expect(page.locator('html')).toHaveAttribute('data-recognition-locale', 'te-IN');
});
