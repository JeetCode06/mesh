import {
  makePaymentRef,
  normaliseUtr,
  upiAmount,
  upiLink,
} from './upi-payment';
import { toCsv } from '../funds/csv';

describe('UPI payments', () => {
  it('makes short, unambiguous references', () => {
    const refs = new Set(Array.from({ length: 200 }, makePaymentRef));
    expect(refs.size).toBe(200);
    for (const r of refs) expect(r).toMatch(/^MSH-[A-HJ-NP-Z2-9]{6}$/);
  });

  it('formats amounts the way UPI apps expect', () => {
    expect(upiAmount(100)).toBe('100.00');
    expect(upiAmount(49.5)).toBe('49.50');
  });

  it('builds a standard upi://pay link', () => {
    const link = upiLink({
      upiId: 'robotics@okbank',
      payee: 'Robotics Club',
      amount: 150,
      ref: 'MSH-ABC234',
      note: 'Line Follower Challenge',
    });
    const url = new URL(link);
    expect(url.protocol).toBe('upi:');
    expect(url.searchParams.get('pa')).toBe('robotics@okbank');
    expect(url.searchParams.get('pn')).toBe('Robotics Club');
    expect(url.searchParams.get('am')).toBe('150.00');
    expect(url.searchParams.get('cu')).toBe('INR');
    expect(url.searchParams.get('tn')).toBe(
      'MSH-ABC234 Line Follower Challenge',
    );
    expect(link).not.toContain('+'); // some apps show "+" literally
  });

  it.each([
    ['4123 5678 9012', '412356789012'],
    ['412356789012', '412356789012'],
    ['axisb-12345678901', 'AXISB12345678901'],
  ])('accepts %s', (raw, clean) => {
    expect(normaliseUtr(raw)).toBe(clean);
  });

  it.each(['12345', 'paid already!', 'ABCDEFGHIJKL', ''])(
    'refuses %j',
    (raw) => {
      expect(normaliseUtr(raw)).toBeNull();
    },
  );
});

describe('ledger CSV', () => {
  it('quotes, escapes and defuses formulas', () => {
    const csv = toCsv([
      ['Description', 'Amount'],
      ['Snacks, tea', '1200.00'],
      ['=HYPERLINK("x")', '-50.00'],
      ['He said "hi"', '+1'],
    ]);
    const lines = csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[1]).toBe('"Snacks, tea",1200.00');
    expect(lines[2]).toBe(`"'=HYPERLINK(""x"")",-50.00`);
    expect(lines[3]).toBe(`"He said ""hi""",'+1`);
  });
});
