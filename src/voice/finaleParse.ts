import type { PaidMethod, PaymentMethod, ReportMetric, ReportPeriod } from '../types';
import type { Lexicon } from './languages';
import { findPhrase, stripPhrase, tokenize } from './normalizer';
import { foldNumbers, type Token } from './numbers';

export interface SplitSaid {
  /** Amount paid now, in rupees. */
  paidRupees: number;
  paidMethod: PaidMethod;
  restMethod: PaymentMethod;
  /** "Ramesh ka bill 305": the total the shopkeeper said, to check against the bill. */
  statedTotalRupees: number | null;
  /** "aadha cash, aadha udhaar": half the bill paid now (paidRupees is then 0). */
  paidHalf?: boolean;
}

/** "half": "aadha cash aadha khate mein", "half cash half credit", "సగం క్యాష్ సగం ఖాతాలో". */
export const HALF_WORDS = new Set(['aadha', 'aadhe', 'aadhi', 'adha', 'adhe', 'आधा', 'आधे', 'आधी', 'half', 'sagam', 'సగం', 'సగము', 'paadhi', 'பாதி', 'ardha', 'अर्धा', 'अर्धे', 'अर्धी', 'adhek', 'ardhek', 'অর্ধেক', 'আধা']);

/** Single words that put the rest on an account ("rest on Ramesh account", "baaki Ramesh khate"). */
const ACCOUNT_WORDS = ['account', 'khata', 'khate', 'khaate', 'credit', 'udhaar', 'udhar', 'खाता', 'खाते', 'उधार', 'ఖాతా', 'ఖాతాలో', 'అప్పు', 'appu', 'khatalo'];

const BILL_WORDS = new Set(['bill', 'बिल', 'బిల్లు', 'billu', 'total', 'टोटल', 'कुल', 'kul', 'మొత్తం', 'mottam']);

const nums = (tokens: Token[]) => tokens.flatMap((t, i) => (t.type === 'num' ? [{ value: t.value, i }] : []));

/**
 * "305 ka bill, 100 cash mila, baaki udhaar", "100 paid in cash, rest on credit",
 * "100 cash, baaki UPI", "వంద నగదు ఇచ్చారు, మిగతా ఖాతాలో".
 * The words after "baaki / rest / migatha" say where the rest goes; the words before say what was paid now.
 * Returns null unless both halves are clear: an unclear split is never guessed.
 */
export function detectSplit(normalized: string, lex: Lexicon, upiWords: string[], namesCustomer: (text: string) => boolean = () => false): SplitSaid | null {
  const rest = findPhrase(normalized, lex.keywords.splitRest);
  const padded = ` ${normalized} `;
  // "aadha cash aadha Imran ke khate mein": the second "half" starts the rest.
  const halves = normalized.split(/\s+/).filter((w) => HALF_WORDS.has(w));
  let at = rest ? padded.indexOf(` ${rest}`) : -1;
  if (!rest && halves.length >= 2) {
    const first = padded.indexOf(` ${halves[0]} `);
    at = padded.indexOf(` ${halves[1]} `, first + halves[0].length + 1);
  }
  if (at < 0) return null;
  const before = padded.slice(0, at).trim();
  const after = padded.slice(at).trim();
  const cashWords = [...lex.keywords.metricCash, ...lex.keywords.cash];
  let restMethod: PaymentMethod | null = null;
  if (findPhrase(after, lex.keywords.credit) || findPhrase(after, ACCOUNT_WORDS)) restMethod = 'credit';
  else if (findPhrase(after, upiWords)) restMethod = 'upi';
  else if (findPhrase(after, cashWords)) restMethod = 'cash';
  // "250 cash, put the rest on Murugan": a customer named after "rest" means their account.
  else if (namesCustomer(after)) restMethod = 'credit';
  if (!restMethod) return null;
  const saidUpi = findPhrase(before, upiWords) !== null;
  const saidPaid = saidUpi || findPhrase(before, cashWords) !== null || findPhrase(before, lex.keywords.paidNow) !== null || findPhrase(before, lex.keywords.payment) !== null;
  if (!saidPaid) return null;
  const tokens = foldNumbers(tokenize(before), lex);
  const found = nums(tokens);
  const half = before.split(/\s+/).some((w) => HALF_WORDS.has(w));
  // "aadha" / "half" also reads as the number 0.5: with no other amount said, it is half the bill, never ₹0.50.
  if (half && found.every((f) => f.value < 1)) return restMethod === (saidUpi ? 'upi' : 'cash') ? null : { paidRupees: 0, paidMethod: saidUpi ? 'upi' : 'cash', restMethod, statedTotalRupees: null, paidHalf: true };
  if (!found.length) return null;
  const paid = found[found.length - 1];
  // Never a part payment of less than a rupee.
  if (paid.value < 1) return null;
  let statedTotalRupees: number | null = null;
  if (found.length >= 2) {
    const first = found[0];
    const near = tokens.slice(Math.max(0, first.i - 2), first.i + 3).some((t) => t.type === 'word' && BILL_WORDS.has(t.text));
    if (near && first.value > paid.value) statedTotalRupees = first.value;
  }
  const paidMethod: PaidMethod = saidUpi ? 'upi' : 'cash';
  if (restMethod === paidMethod) return null;
  return { paidRupees: paid.value, paidMethod, restMethod, statedTotalRupees };
}

export interface ReportSaid {
  metric: ReportMetric;
  period: ReportPeriod;
}

/**
 * "aaj UPI mein kitna aaya", "how much cash today", "is hafte ki bikri kitni", "total outstanding",
 * "ఈరోజు UPI ఎంత వచ్చింది". Needs a question word (or the outstanding phrase) and no amount,
 * so statements like "Ramesh ne aaj 200 diye" stay payments.
 */
export function detectReport(normalized: string, lex: Lexicon, upiWords: string[]): ReportSaid | null {
  const k = lex.keywords;
  if (findPhrase(normalized, k.metricOutstanding)) return { metric: 'outstanding', period: 'today' };
  let period: ReportPeriod | null = null;
  let text = normalized;
  for (const [p, group] of [['month', k.periodMonth], ['week', k.periodWeek], ['yesterday', k.periodYesterday], ['today', k.periodToday]] as const) {
    const phrase = findPhrase(text, group);
    if (phrase) {
      period ??= p;
      text = stripPhrase(text, phrase);
    }
  }
  const asked = findPhrase(normalized, k.question) !== null;
  // "is hafte ki bikri", "sales this week": a past period and a figure are a question even without "kitna".
  if (!asked && (period === null || period === 'today')) return null;
  // Any amount said (after taking out "7 din") means this is not a question about a figure.
  if (foldNumbers(tokenize(text), lex).some((t) => t.type === 'num')) return null;
  let metric: ReportMetric | null = null;
  if (findPhrase(normalized, k.metricRepay)) metric = 'repayments';
  else if (findPhrase(normalized, k.metricBills)) metric = 'bills';
  else if (findPhrase(normalized, upiWords)) metric = 'upi';
  else if (findPhrase(normalized, k.metricCredit) || findPhrase(normalized, k.credit)) metric = period ? 'credit' : 'outstanding';
  else if (findPhrase(normalized, k.metricCash)) metric = 'cash';
  else if (findPhrase(normalized, k.metricSales)) metric = 'sales';
  if (!metric) return null;
  if (!asked && (!['sales', 'cash', 'upi', 'repayments'].includes(metric) || findPhrase(normalized, k.credit))) return null;
  return { metric, period: period ?? 'today' };
}
