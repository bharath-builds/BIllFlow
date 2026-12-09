import { describe, expect, it } from 'vitest';
import { buildReminder, normalizePhone, smsLink, whatsappLink } from '../src/domain/reminders';
import { formatMoney, parseRupeeInput } from '../src/utils/money';
import { getBilingualUi } from '../src/voice/bilingualUi';
import { LANGUAGE_ORDER } from '../src/voice/languages';

describe('diaspora currency & phone formatting', () => {
  it('formats Indian and diaspora currencies accurately', () => {
    expect(formatMoney(12345650, 'INR')).toBe('₹1,23,456.50');
    expect(formatMoney(1250, 'USD')).toBe('$12.50');
    expect(formatMoney(1250, 'GBP')).toBe('£12.50');
    expect(formatMoney(4500, 'AED')).toBe('AED 45');
    expect(formatMoney(1850, 'SGD')).toBe('S$18.50');
    expect(formatMoney(2400, 'CAD')).toBe('C$24');
    expect(formatMoney(1900, 'AUD')).toBe('A$19');
  });

  it('parses currency-prefixed inputs across regions', () => {
    expect(parseRupeeInput('₹1,200.50')).toBe(120050);
    expect(parseRupeeInput('$12.50')).toBe(1250);
    expect(parseRupeeInput('£9.99')).toBe(999);
    expect(parseRupeeInput('S$18.50')).toBe(1850);
    expect(parseRupeeInput('AED 45')).toBe(4500);
  });

  it('validates Indian mobiles strictly for IN and international phones for diaspora regions', () => {
    expect(normalizePhone('+91 98765 43210', 'IN')).toBe('9876543210');
    expect(normalizePhone('12345', 'IN')).toBeNull();
    expect(normalizePhone('+1 (555) 234-5678', 'US')).toBe('+15552345678');
    expect(normalizePhone('+44 7700 900123', 'UK')).toBe('+447700900123');
    expect(normalizePhone('123', 'US')).toBeNull();
    expect(whatsappLink('+15552345678', 'Hi')).toBe('https://wa.me/15552345678?text=Hi');
    expect(smsLink('+15552345678', 'Hi')).toBe('sms:+15552345678?body=Hi');
    expect(buildReminder('en', 'Ramesh', 1250, 'Desi Mart', 'pay@desimart', 'USD')).toContain('12.50');
  });

  it('provides bilingual UI labels and 3 quick commands for every supported language', () => {
    for (const lang of LANGUAGE_ORDER) {
      const ui = getBilingualUi(lang);
      expect(ui.voiceCue.length).toBeGreaterThan(0);
      expect(ui.today.length).toBeGreaterThan(0);
      expect(ui.udhaar.length).toBeGreaterThan(0);
      expect(ui.quickCommands).toHaveLength(3);
    }
  });
});
