"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { extractErrorMessage } from "@/lib/api/client";
import { createRazorpayOrder, verifyRazorpayPayment, type RazorpayCheckoutResult } from "@/lib/api/payments";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

interface RazorpayCheckout {
  open(): void;
  on(event: "payment.failed", handler: (response: { error?: { description?: string } }) => void): void;
}
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayCheckout;

let loading: Promise<RazorpayConstructor> | null = null;

/** Razorpay's Checkout script, loaded once, when someone first pays. */
function loadCheckout(): Promise<RazorpayConstructor> {
  const ready = (window as { Razorpay?: RazorpayConstructor }).Razorpay;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.async = true;
    script.onload = () => resolve((window as { Razorpay?: RazorpayConstructor }).Razorpay!);
    script.onerror = () => {
      loading = null;
      reject(new Error("Couldn't load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
  return loading;
}

/** Pays for a registration through Razorpay Checkout, then confirms it with Mesh. */
export function RazorpayPayButton({
  registrationId,
  onPaid,
  className,
}: {
  registrationId: string;
  onPaid: () => void;
  className?: string;
}) {
  const { state } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function pay() {
    setBusy(true);
    try {
      const [Razorpay, order] = await Promise.all([loadCheckout(), createRazorpayOrder(registrationId)]);
      const user = state.status === "authenticated" ? state.user : null;
      const checkout = new Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: "Mesh",
        description: order.event_title,
        prefill: user ? { name: user.name, email: user.email } : undefined,
        theme: { color: "#FFA600" },
        handler: (result: RazorpayCheckoutResult) => {
          verifyRazorpayPayment(result)
            .then((r) => {
              if (r.status === "CONFIRMED") {
                toast("Paid. You're registered!", "success");
                onPaid();
              } else {
                toast("Your payment arrived after registration closed, so it's being refunded.", "error");
              }
            })
            .catch((err) => toast(extractErrorMessage(err), "error"))
            .finally(() => setBusy(false));
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on("payment.failed", (r) => toast(r.error?.description ?? "The payment didn't go through.", "error"));
      checkout.open();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setBusy(false);
    }
  }

  return (
    <Button onClick={() => void pay()} loading={busy} className={className}>
      Pay now
    </Button>
  );
}
