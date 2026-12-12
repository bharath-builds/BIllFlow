import { expect, test, type Page } from '@playwright/test';

const TELUGU = 'విచిత్రమైన అభ్యర్థన';

async function enterTeluguDemo(page: Page) {
  await page.addInitScript((text) => {
    localStorage.setItem('billflow:device', JSON.stringify({
      ai: { enabled: true },
      stt: { indic: false },
      voice: { conversation: false, conversationChosen: true },
      tts: { natural: false, naturalChosen: true },
    }));
    class Recognition {
      onstart: (() => void) | null = null;
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        queueMicrotask(() => {
          this.onstart?.();
          this.onresult?.({ results: [Object.assign([{ transcript: text, confidence: 0.95 }], { isFinal: true })] });
          this.onend?.();
        });
      }
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition });
  }, TELUGU);
  // The local AI is "running" for these tests, whether or not Ollama is on this computer.
  await page.route('**/api/tags', (route) => route.fulfill({ json: { models: [{ name: 'qwen3:4b' }, { name: 'bge-m3:latest' }] } }));
  await page.route('**/api/embed', (route) => {
    const body = route.request().postDataJSON() as { input: string | string[] };
    const inputs = Array.isArray(body.input) ? body.input : [body.input];
    return route.fulfill({ json: { embeddings: inputs.map(() => [1, 0]) } });
  });
  await page.goto('/');
  await page.getByTestId('try-demo').click();
  await page.getByTestId('lang-te').click();
  await page.getByTestId('language-next').click();
  await page.getByTestId('shop-submit').click();
  await page.getByTestId('demo-setup-finish').click();
}

test('keeps recognized Telugu visible while the assistant is thinking', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/chat', async (route) => {
    await pending;
    await route.fulfill({ json: { message: { content: '{"action":"none"}' } } });
  });
  try {
    await enterTeluguDemo(page);
    await page.getByTestId('mic-hero').click();
    await expect(page.getByTestId('processing-transcript')).toHaveText(TELUGU);
    await expect(page.getByTestId('speech-processing')).toContainText('మీ మాటలను అర్థం చేసుకుంటున్నాను');
    release();
    await expect(page.getByTestId('assistant-response')).toBeVisible();
    await expect(page.getByTestId('speech-processing')).toHaveCount(0);
    await expect(page.getByTestId('assistant').getByText(TELUGU, { exact: true })).toBeVisible();
  } finally {
    release();
  }
});

test('can cancel a pending Telugu command without applying its late reply', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/chat', async (route) => {
    await pending;
    await route.fulfill({ json: { message: { content: '{"action":"none"}' } } });
  });
  try {
    await enterTeluguDemo(page);
    await page.getByTestId('mic-hero').click();
    await expect(page.getByTestId('processing-transcript')).toHaveText(TELUGU);
    await page.getByTestId('speech-processing').getByRole('button', { name: 'Cancel', exact: true }).click();
    release();
    await expect(page.getByTestId('speech-processing')).toHaveCount(0);
    await expect(page.getByTestId('assistant-response')).toHaveCount(0);
  } finally {
    release();
  }
});
