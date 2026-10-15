import { apiClient } from "./client";
import type { ApiEnvelope, RegistrationStatus } from "./types";

/** Payments through Razorpay. Direct UPI payments to a club are in registrations.ts. */

export interface RazorpayOrder {
  order_id: string;
  /** In paise. */
  amount: number;
  currency: string;
  key_id: string;
  event_title: string;
}

export interface RazorpayCheckoutResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export async function createRazorpayOrder(registrationId: string): Promise<RazorpayOrder> {
  const res = await apiClient.post<ApiEnvelope<RazorpayOrder>>("/payments/razorpay/order", { registrationId });
  return res.data.data;
}

export async function verifyRazorpayPayment(
  result: RazorpayCheckoutResult,
): Promise<{ registration_id: string; status: RegistrationStatus }> {
  const res = await apiClient.post<ApiEnvelope<{ registration_id: string; status: RegistrationStatus }>>(
    "/payments/razorpay/verify",
    { order_id: result.razorpay_order_id, payment_id: result.razorpay_payment_id, signature: result.razorpay_signature },
  );
  return res.data.data;
}
