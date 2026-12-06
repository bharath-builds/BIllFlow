import { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { Sheet } from '../src/components/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Regression (2026-12-05): the assistant sheet moved focus on every render, because its
 * onClose is a new function each time. Typing re-renders, so focus left the input after
 * one word and the phone keyboard closed.
 */
function Typing() {
  const [text, setText] = useState('');
  // A new onClose every render, as AssistantSheet passes it.
  return h(Sheet, { open: true, onClose: () => {}, title: 'Assistant', children: h('p', null, text) }, h('input', { 'data-testid': 'in', value: text, onChange: (e: { target: { value: string } }) => setText(e.target.value) }));
}

describe('sheet focus', () => {
  it('keeps focus in the input while typing re-renders the sheet', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(h(Typing)));
    const input = host.querySelector<HTMLInputElement>('[data-testid="in"]')!;
    input.focus();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    for (const value of ['e', 'ek', 'ek k', 'ek kilo daal']) {
      await act(async () => {
        setValue.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(document.activeElement).toBe(input);
    }
    expect(input.value).toBe('ek kilo daal');
    await act(async () => root.unmount());
  });
});
