import * as crypto from 'crypto';

/** Unpaid UPI registrations without a reported transaction give their seat back after this. */
export const UPI_HOLD_HOURS = 3;

// No 0/O or 1/I, so a reference read out over the phone is unambiguous.
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A short code the payer puts in the UPI note, e.g. "MSH-7K2QX9". */
export function makePaymentRef(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (const b of bytes) code += REF_ALPHABET[b % REF_ALPHABET.length];
  return `MSH-${code}`;
}

/** Rupees as stored on events (numeric) to the "123.00" UPI expects. */
export function upiAmount(rupees: number): string {
  return (Math.round(rupees * 100) / 100).toFixed(2);
}

/**
 * The standard UPI deep link; any UPI app opens it with the payee, amount
 * and note filled in. See NPCI's "UPI linking specs".
 */
export function upiLink(opts: {
  upiId: string;
  payee: string;
  amount: number;
  ref: string;
  note: string;
}): string {
  const params = new URLSearchParams({
    pa: opts.upiId,
    pn: opts.payee.slice(0, 50),
    am: upiAmount(opts.amount),
    cu: 'INR',
    tr: opts.ref,
    tn: `${opts.ref} ${opts.note}`.slice(0, 80),
  });
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
}

/**
 * UPI transaction references are 12 digits. Some banks show longer
 * alphanumeric IDs, so accept those too, but nothing that isn't an ID.
 */
export function normaliseUtr(raw: string): string | null {
  const utr = raw.replace(/[\s-]/g, '').toUpperCase();
  return /^[0-9A-Z]{10,35}$/.test(utr) && /\d/.test(utr) ? utr : null;
}
