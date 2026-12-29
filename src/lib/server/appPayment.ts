/**
 * How parents pay the institute (server only). The app never moves money: it shows where to pay, and
 * the Admin marks the bill paid as before.
 *
 *   Bank details  account name, bank, account number / IBAN, bank code (IFSC / SWIFT / sort code / routing), note
 *   Pay link      the institute's own payment link (Razorpay, PayPal, Stripe…) → a "Pay now" button
 *   Pay by UPI    India only: opens GPay / PhonePe / Paytm with the branch's UPI ID (set on the website) and amount
 *
 * Saved in app_settings key 'payment' (one for the whole institute).
 */
import type { Query } from './db';
import { getSetting, setSetting } from './appLeave';

export interface Bank { accountName: string; bankName: string; accountNumber: string; bankCode: string; note: string }
export interface PaymentSettings { bank: Bank; link: { url: string; label: string }; upiButton: boolean }

export const PAYMENT_DEFAULT: PaymentSettings = {
  bank: { accountName: '', bankName: '', accountNumber: '', bankCode: '', note: '' },
  link: { url: '', label: '' },
  upiButton: true,
};

export async function paymentSettings(q: Query, ws: string): Promise<PaymentSettings> {
  const s = await getSetting<PaymentSettings>(q, ws, 'payment', PAYMENT_DEFAULT);
  return { bank: { ...PAYMENT_DEFAULT.bank, ...s.bank }, link: { ...PAYMENT_DEFAULT.link, ...s.link }, upiButton: s.upiButton !== false };
}

export const savePaymentSettings = (q: Query, ws: string, s: PaymentSettings) => setSetting(q, ws, 'payment', s);

/** A web link that is safe to open: https only. */
export function cleanLink(raw: string): string | null {
  const v = raw.trim();
  if (!v) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** What the parent sees (only what's filled in). */
export function paymentForFamily(s: PaymentSettings) {
  const b = s.bank;
  const hasBank = !!(b.accountNumber || b.note);
  return {
    bank: hasBank ? b : null,
    link: s.link.url ? { url: s.link.url, label: s.link.label || 'Pay now' } : null,
    upiButton: s.upiButton,
  };
}
