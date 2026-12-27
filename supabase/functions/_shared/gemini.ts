/** Gemini's generateContent request and answer. No imports, so it runs in the app's tests and on the server. */

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const geminiUrl = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

const orNull = (type: string) => ({ type: [type, 'null'] });
const UNIT = { type: ['string', 'null'], enum: ['kg', 'g', 'l', 'ml', 'piece', 'packet', 'dozen', 'metre', 'strip', 'pair', null] };
const action = (name: string, properties: Record<string, unknown> = {}) => ({
  type: 'object',
  properties: { action: { type: 'string', enum: [name] }, ...properties },
  required: ['action', ...Object.keys(properties)],
});
const STEPS = [
  action('add_items', {
    items: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: { productId: { type: 'string' }, qty: orNull('number'), unit: UNIT, price: orNull('number'), priceKind: { type: ['string', 'null'], enum: ['rate', 'total', null] } },
        required: ['productId', 'qty', 'unit', 'price', 'priceKind'],
      },
    },
  }),
  action('choose', { productIds: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 }, qty: orNull('number'), unit: UNIT }),
  action('update_qty', { productId: { type: 'string' }, qty: { type: 'number' }, unit: UNIT }),
  action('remove_item', { productId: { type: 'string' } }),
  action('apply_discount', { amount: orNull('number'), percent: orNull('number') }),
  action('report_query', {
    metric: { type: 'string', enum: ['sales', 'cash', 'upi', 'credit', 'repayments', 'outstanding', 'bills'] },
    period: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'] },
  }),
  action('check_balance', { customerId: { type: 'string' } }),
  action('record_payment', { customerId: { type: 'string' }, amount: { type: 'number' } }),
  action('credit_bill', { customerId: { type: 'string' } }),
  action('create_product', { name: { type: 'string' }, sellPrice: orNull('number'), costPrice: orNull('number'), unit: UNIT, stock: orNull('number') }),
  action('none'),
];
/** The answers the rules allow (prompt.ts). Without it Gemini sometimes writes broken JSON. The app still checks every answer itself. */
export const ANSWER_SCHEMA = { anyOf: [...STEPS, action('plan', { steps: { type: 'array', items: { anyOf: STEPS }, minItems: 1, maxItems: 3 } })] };

/** Sampling settings (temperature…) are deprecated from Gemini 3.5 on, so none are sent. */
export function geminiRequest(system: string, prompt: string) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    // Thinking counts as output, so the limit leaves room for it.
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: ANSWER_SCHEMA, maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'MINIMAL' } },
  };
}

interface GeminiBody {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

/** The JSON object in the answer. Throws when it was cut off, blocked, empty or not JSON. */
export function readGeminiJson(body: unknown): unknown {
  const c = (body as GeminiBody | null)?.candidates?.[0];
  if (!c) throw new Error('Gemini gave no answer');
  if (c.finishReason && c.finishReason !== 'STOP') throw new Error(`Gemini stopped: ${c.finishReason}`);
  const text = (c.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
  return tidy(JSON.parse(text));
}

/**
 * Gemini sometimes answers "choose" with one product, which the app refuses (a choice needs two).
 * It means that product, so it becomes a pick, which the app checks and shows highlighted as usual.
 */
function tidy(v: unknown): unknown {
  if (typeof v !== 'object' || v === null) return v;
  const p = v as Record<string, unknown>;
  if (Array.isArray(p.steps)) return { ...p, steps: p.steps.map(tidy) };
  if (p.action !== 'choose' || !Array.isArray(p.productIds) || p.productIds.length !== 1) return v;
  return { action: 'add_items', items: [{ productId: p.productIds[0], qty: p.qty ?? null, unit: p.unit ?? null, price: null, priceKind: null }] };
}

export interface GeminiUsage {
  input: number;
  /** Includes thinking, which is billed as output. */
  output: number;
}

export function readGeminiUsage(body: unknown): GeminiUsage {
  const u = (body as GeminiBody | null)?.usageMetadata;
  return { input: u?.promptTokenCount ?? 0, output: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) };
}
