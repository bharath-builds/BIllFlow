import { describe, expect, it } from 'vitest';
import type { Lang } from '../src/types';
import { fresh, say } from './helpers';

/** Customers added after the three demo regulars (Ramesh, Sunita, Imran). */
const added = (s: ReturnType<typeof fresh>) => s.data.customers.slice(3).map((c) => c.name);

describe('new customer: the name is asked, then the khata opens', () => {
  const ASKS: [Lang, string, string][] = [
    ['hi', 'naya customer banalo', 'Naye customer ka naam kya hai?'],
    ['hi', 'naya customer banao', 'Naye customer ka naam kya hai?'],
    ['hi', 'ek naya customer add karo', 'Naye customer ka naam kya hai?'],
    ['hi', 'naya grahak jodo', 'Naye customer ka naam kya hai?'],
    ['hi', 'customer add karna hai', 'Naye customer ka naam kya hai?'],
    ['hi', 'naye customer ka khata kholo', 'Naye customer ka naam kya hai?'],
    ['hi', 'ek naya khata kholna hai', 'Naye customer ka naam kya hai?'],
    ['hi', 'नया ग्राहक जोड़ो', 'Naye customer ka naam kya hai?'],
    ['te', 'kotta customer ni add chesko', 'కొత్త కస్టమర్ పేరు ఏమిటి?'],
    ['te', 'kottha customer add cheyyi', 'కొత్త కస్టమర్ పేరు ఏమిటి?'],
    ['te', 'kotha customer ni add cheyandi', 'కొత్త కస్టమర్ పేరు ఏమిటి?'],
    ['te', 'కొత్త కస్టమర్ ని యాడ్ చేయి', 'కొత్త కస్టమర్ పేరు ఏమిటి?'],
    ['te', 'కొత్త కస్టమర్‌ను చేర్చు', 'కొత్త కస్టమర్ పేరు ఏమిటి?'],
    ['te', 'kotta khata teruvu', 'కొత్త కస్టమర్ పేరు ఏమిటి?'],
    ['en', 'add a new customer', "What is the new customer's name?"],
    ['en', 'create a customer', "What is the new customer's name?"],
    ['en', 'I want to add a customer', "What is the new customer's name?"],
    ['en', 'new customer please', "What is the new customer's name?"],
    ['en', 'open a new khata', "What is the new customer's name?"],
    ['ta', 'puthiya customer add pannu', 'புதிய வாடிக்கையாளர் பெயர் என்ன?'],
    ['mr', 'navin grahak joda', 'नवीन ग्राहकाचे नाव काय?'],
    ['bn', 'notun grahok jog koro', 'নতুন খদ্দেরের নাম কী?'],
  ];
  it.each(ASKS)('%s "%s" asks the name and adds nobody yet', (lang, text, question) => {
    const r = say(fresh(lang), text);
    expect(r.last.message).toBe(question);
    expect(r.state.ctx.pending?.kind).toBe('need_customer_name');
    expect(added(r.state)).toEqual([]);
  });

  const ANSWERS: [Lang, string, string][] = [
    ['hi', 'Suresh', 'Suresh'],
    ['hi', 'uska naam Suresh hai', 'Suresh'],
    ['hi', 'naam Suresh Kumar', 'Suresh Kumar'],
    ['hi', 'सुरेश', 'सुरेश'],
    ['hi', 'Suresh bhai', 'Suresh'],
    ['te', 'Ravi', 'Ravi'],
    ['te', 'peru Ravi', 'Ravi'],
    ['te', 'ఆయన పేరు రవి', 'రవి'],
    ['en', 'Suresh', 'Suresh'],
    ['en', 'his name is Suresh', 'Suresh'],
    ['en', 'Suresh Kumar', 'Suresh Kumar'],
  ];
  it.each(ANSWERS)('%s answer "%s" opens the khata of %s', (lang, answer, name) => {
    const r = say(fresh(lang), lang === 'te' ? 'kotta customer ni add chesko' : lang === 'en' ? 'add a new customer' : 'naya customer banao', answer);
    expect(added(r.state)).toEqual([name]);
    expect(r.state.ctx.pending).toBeNull();
    expect(r.last.mutated).toBe(true);
    expect(r.last.message).toContain(name);
  });

  it('the reply says the khata is open and how to put a bill on it', () => {
    expect(say(fresh('hi'), 'naya customer banao', 'Suresh').last.message).toBe('Suresh ka naya khata khul gaya. Udhaar likhne ke liye boliye: "Suresh ke khate mein daal do".');
    expect(say(fresh('te'), 'kotta customer ni add chesko', 'Ravi').last.message).toBe('Ravi పేరుతో కొత్త ఖాతా తెరిచాను. అప్పు రాయాలంటే "Ravi ఖాతాలో రాయి" అని చెప్పండి.');
  });

  it('the new khata works straight away: a bill goes on it, and the balance is read back', () => {
    let r = say(fresh('hi'), 'naya customer banao', 'Suresh', 'daal 2 kilo 180', 'Suresh ke khate mein daal do', 'haan');
    const suresh = r.state.data.customers.find((c) => c.name === 'Suresh')!;
    expect(r.state.data.ledger.filter((e) => e.customerId === suresh.id).reduce((a, e) => a + e.amountPaise, 0)).toBe(18_000);
    r = say(r.state, 'Suresh ka kitna baaki hai?');
    expect(r.last.message).toContain('180');
  });
});

describe('new customer with the name in the same sentence', () => {
  const SAID: [Lang, string, string][] = [
    ['hi', 'Suresh naam ka naya customer banao', 'Suresh'],
    ['hi', 'naya customer Suresh', 'Suresh'],
    ['hi', 'naya customer Suresh Kumar banao', 'Suresh Kumar'],
    ['te', 'Ravi ani kotta customer add chey', 'Ravi'],
    ['te', 'రవి అనే కొత్త కస్టమర్ ని చేర్చు', 'రవి'],
    ['en', 'add customer Suresh', 'Suresh'],
    ['en', 'add Ravi as a new customer', 'Ravi'],
    ['en', 'make a new customer named Suresh', 'Suresh'],
    ['bn', 'notun grahok Rahim', 'Rahim'],
  ];
  it.each(SAID)('%s "%s" adds %s without asking', (lang, text, name) => {
    const r = say(fresh(lang), text);
    expect(added(r.state)).toEqual([name]);
    expect(r.state.ctx.pending).toBeNull();
  });

  it('never takes a verb as the name (the old bug made "Banalo", "Chesko", "Jodo")', () => {
    for (const [lang, text] of [['hi', 'naya customer banalo'], ['hi', 'naya grahak jodo'], ['hi', 'ek naya khata kholna hai'], ['te', 'kotta customer ni add chesko'], ['te', 'kotha customer ni add cheyandi'], ['te', 'కొత్త కస్టమర్ ని యాడ్ చేయి'], ['en', 'add Ravi as a new customer']] as [Lang, string][]) {
      const names = added(say(fresh(lang), text).state);
      for (const bad of ['Banalo', 'Jodo', 'Kholna', 'Chesko', 'Cheyandi', 'యాడ్', 'As', 'Ravi As']) expect(names).not.toContain(bad);
    }
  });

  it('a phone number said with the name is kept, even in two groups', () => {
    const r = say(fresh('hi'), 'naya customer Suresh 98765 43210');
    expect(r.state.data.customers.find((c) => c.name === 'Suresh')?.phone).toBe('9876543210');
  });
});

describe('what is not a new customer', () => {
  it('an existing name is not added twice', () => {
    const r = say(fresh('hi'), 'naya customer Ramesh');
    expect(r.last.message).toBe('Ramesh pehle se hai.');
    expect(added(r.state)).toEqual([]);
  });
  it('"nahi" after the question cancels; nothing is added', () => {
    const r = say(fresh('hi'), 'naya customer banao', 'nahi');
    expect(r.state.ctx.pending).toBeNull();
    expect(added(r.state)).toEqual([]);
  });
  it('"haan" is not a name: the question is asked again', () => {
    const r = say(fresh('hi'), 'naya customer banao', 'haan');
    expect(r.last.message).toBe('Naye customer ka naam kya hai?');
    expect(r.state.ctx.pending?.kind).toBe('need_customer_name');
    expect(added(say(r.state, 'Suresh').state)).toEqual(['Suresh']);
  });
  it('a billing line instead of a name is billed, not taken as a name', () => {
    const r = say(fresh('hi'), 'naya customer banao', 'daal 2 kilo 180');
    expect(added(r.state)).toEqual([]);
    expect(r.state.data.draft.items).toHaveLength(1);
  });
  it('"don\'t add" is not a request', () => {
    expect(added(say(fresh('hi'), 'customer add mat karo').state)).toEqual([]);
    expect(added(say(fresh('te'), 'kotta customer add cheyaku').state)).toEqual([]);
  });
  it('credit to an existing khata stays a credit sale', () => {
    const hi = say(fresh('hi'), 'daal 2 kilo 180', 'Ramesh ke khate mein daal do');
    expect(hi.state.ctx.pending?.kind).toBe('confirm_credit');
    const te = say(fresh('te'), 'pappu 2 kilo 180', 'Ramesh khatalo rayi');
    expect(te.state.ctx.pending?.kind).toBe('confirm_credit');
    expect(added(hi.state)).toEqual([]);
    expect(added(te.state)).toEqual([]);
  });
  it('a bill sentence about a customer is billing ("customer ka bill banao")', () => {
    expect(added(say(fresh('hi'), 'customer ka bill banao').state)).toEqual([]);
  });
});

describe('a bill already on the counter', () => {
  it('after adding the customer, offers to put the bill on the new khata, and waits for "haan"', () => {
    let r = say(fresh('hi'), 'daal 2 kilo 180', 'naya customer banao', 'Suresh');
    expect(added(r.state)).toEqual(['Suresh']);
    expect(r.state.ctx.pending?.kind).toBe('confirm_credit');
    expect(r.state.data.bills.filter((b) => b.customerId)).toHaveLength(0);
    r = say(r.state, 'haan');
    const suresh = r.state.data.customers.find((c) => c.name === 'Suresh')!;
    expect(r.state.data.bills.filter((b) => b.customerId === suresh.id)).toHaveLength(1);
  });
  it('"nahi" keeps the customer and the bill, and puts nothing on the khata', () => {
    const r = say(fresh('hi'), 'daal 2 kilo 180', 'naya customer banao', 'Suresh', 'nahi');
    expect(added(r.state)).toEqual(['Suresh']);
    expect(r.state.data.draft.items).toHaveLength(1);
    expect(r.state.data.bills.filter((b) => b.customerId)).toHaveLength(0);
  });
});

describe('generic verbs alone do not add a customer', () => {
  it.each([
    ['hi', 'customer ka hisaab banao'],
    ['hi', 'Ramesh customer ka hisaab kar do'],
    ['en', 'make the customer bill'],
    ['hi', 'customer likho'],
  ] as [Lang, string][])('%s "%s"', (lang, text) => {
    expect(added(say(fresh(lang), text).state)).toEqual([]);
  });
});
