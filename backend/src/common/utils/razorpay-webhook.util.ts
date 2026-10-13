import * as crypto from 'crypto';

/**
 * Verifies a Razorpay webhook HMAC-SHA256 signature.
 *
 * Extracted as a shared utility so both the payments webhook
 * (POST /payments/webhook) and the billing subscription webhook
 * (POST /admin/billing/webhook) use identical, audited verification logic.
 *
 * @param rawBody   The raw request body bytes as a string — must be the
 *                  original bytes, NOT re-serialised JSON.
 * @param signature The value of the x-razorpay-signature header.
 * @param secret    The RAZORPAY_WEBHOOK_SECRET env var value.
 * @returns true if the signature is valid, false otherwise.
 */
export function verifyRazorpaySignature(
  rawBody: string,
  signature: string,
  secret: string,
): boolean {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);

  // Lengths must match before timingSafeEqual — unequal lengths leak timing info.
  if (sigBuf.length !== expBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expBuf);
}
