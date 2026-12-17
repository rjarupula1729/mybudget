import { todayISO } from './utils';

export type Instrument = 'SB account' | 'Credit card' | 'Unknown';

export interface ParsedTxn {
  amount: number;
  date: string; // ISO yyyy-mm-dd
  merchant: string;
  bank: string;
  instrument: Instrument;
  kind: 'debit' | 'credit';
  raw: string;
}

const BANKS = [
  'SBI',
  'HDFC',
  'ICICI',
  'AXIS',
  'KOTAK',
  'PNB',
  'BOB',
  'BOI',
  'CANARA',
  'UNION',
  'FEDERAL',
  'YES',
  'INDUSIND',
  'IDFC',
  'RBL',
  'AMEX',
  'CITI',
  'HSBC',
  'PAYTM',
  'GPAY',
  'PHONEPE',
  'STANCHART',
  'SCB',
];

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function findAmount(t: string): number | null {
  const m =
    t.match(/(?:rs\.?|inr|₹)\s*:?\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i) ??
    t.match(/([0-9][0-9,]*(?:\.\d{1,2})?)\s*(?:rs\.?|inr|₹)/i);
  if (!m) return null;
  const v = parseFloat(m[1].replace(/,/g, ''));
  return v > 0 ? v : null;
}

function findDate(t: string): string {
  const ddMmmYy = t.match(
    /(\d{1,2})[-/ ](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ ](\d{2,4})/i
  );
  if (ddMmmYy) {
    const y = ddMmmYy[3].length === 2 ? `20${ddMmmYy[3]}` : ddMmmYy[3];
    return `${y}-${MONTHS[ddMmmYy[2].slice(0, 3).toLowerCase()]}-${ddMmmYy[1].padStart(2, '0')}`;
  }
  const ddmmyy = t.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (ddmmyy) {
    const y = ddmmyy[3].length === 2 ? `20${ddmmyy[3]}` : ddmmyy[3];
    return `${y}-${ddmmyy[2].padStart(2, '0')}-${ddmmyy[1].padStart(2, '0')}`;
  }
  return todayISO();
}

function findBank(t: string): string {
  for (const b of BANKS) {
    if (new RegExp(`\\b${b}\\b`, 'i').test(t)) return b;
  }
  return '';
}

function findInstrument(t: string): Instrument {
  if (/credit\s*card|\bcc\s*(?:card|xx|\*)|\bcard\s*(?:xx|\*)\s*\d{4}/i.test(t))
    return 'Credit card';
  if (/debit\s*card|a\/?c\b|acct|account|sb\s*a\/c|upi|imps|neft|rtgs|vpa|netbank/i.test(t))
    return 'SB account';
  return 'Unknown';
}

function findMerchant(t: string): string {
  const m =
    t.match(/(?:at|to|towards|thru)\s+([A-Za-z0-9&'@.*\- ]{3,40}?)(?:\s+(?:on|dt|dated|for|ref|upi|avl|bal|info|avbl)\b|[.,]|$)/i) ??
    t.match(/(?:upi|vpa)[-/ ]([a-z0-9@.\-_ ]{3,40})/i) ??
    t.match(/(?:ref\s*no\.?\s*\S+\s+)([A-Za-z0-9&'@.*\- ]{3,40})/i);
  if (!m) return '';
  const name = m[1].trim().replace(/[.,-]+$/, '');
  return name.length > 2 ? name : '';
}

function isDebit(t: string): boolean {
  return /debit|spent|purchase|withdraw|paid|payment of|txn|emi debited|dr\b/i.test(
    t
  );
}

function isCredit(t: string): boolean {
  return /credit(?:ed)?|received|deposited|refund|cashback|cr\b/i.test(t) &&
    !/credit\s*card/i.test(t);
}

/** Split pasted text into candidate messages (one SMS per line or paragraph). */
function splitMessages(text: string): string[] {
  const blocks = text
    .split(/\n\s*\n|\r/)
    .map((b) => b.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const b of blocks) {
    // a block may still contain several SMSs joined by newlines
    for (const line of b.split(/\n/)) {
      const s = line.trim();
      if (s) out.push(s);
    }
  }
  return out;
}

export function parseSmsText(text: string): ParsedTxn[] {
  const txns: ParsedTxn[] = [];
  for (const msg of splitMessages(text)) {
    if (!/(rs\.?|inr|₹|txn|a\/c|card|upi)/i.test(msg)) continue;
    const credit = isCredit(msg);
    const debit = isDebit(msg);
    if (!debit && !credit) continue;
    const amount = findAmount(msg);
    if (!amount) continue;
    txns.push({
      amount,
      date: findDate(msg),
      merchant: findMerchant(msg),
      bank: findBank(msg),
      instrument: findInstrument(msg),
      kind: debit && !credit ? 'debit' : 'credit',
      raw: msg.slice(0, 160),
    });
  }
  return txns;
}
