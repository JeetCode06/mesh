"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { register, initiateUpiPayment } from "@/lib/api/registrations";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";

interface Props {
  eventId: string;
  isFree: boolean;
  price: number;
  onClose: () => void;
}

export function RegisterModal({ eventId, isFree, price, onClose }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = useState<"confirm" | "upi-pending">("confirm");
  const [loading, setLoading] = useState(false);
  const [registrationId, setRegistrationId] = useState<string | null>(null);
  const [paymentLink, setPaymentLink] = useState<string | null>(null);
  const inflight = useRef(false);

  async function handleRegister() {
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    try {
      const reg = await register(eventId);
      setRegistrationId(reg.id);

      if (isFree) {
        toast("You're registered!", "success");
        router.push(`/tickets/${reg.id}`);
        return;
      }

      const upi = await initiateUpiPayment(reg.id);
      setPaymentLink(upi.payment_link);
      setStep("upi-pending");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      onClose();
    } finally {
      setLoading(false);
      inflight.current = false;
    }
  }

  function handleDone() {
    if (registrationId) {
      router.push(`/tickets/${registrationId}`);
    } else {
      router.push("/tickets");
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full sm:max-w-sm bg-surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 pb-8">
        {step === "confirm" && (
          <>
            <h2 className="text-[18px] font-bold text-text-primary">
              {isFree ? "Register for free" : `Pay Rs.${price.toFixed(0)}`}
            </h2>
            <p className="mt-1.5 text-sm text-text-secondary">
              {isFree
                ? "Secure your spot. You'll get a QR code ticket by email."
                : "You'll be redirected to a secure payment page. Your spot is reserved for 15 minutes."}
            </p>
            <div className="mt-6 flex gap-3">
              <Button variant="outline" onClick={onClose} className="flex-1">
                Cancel
              </Button>
              <Button onClick={handleRegister} loading={loading} className="flex-1">
                {isFree ? "Confirm" : "Continue to pay"}
              </Button>
            </div>
          </>
        )}

        {step === "upi-pending" && (
          <>
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                <span className="text-amber-600 text-sm font-bold">!</span>
              </div>
              <h2 className="text-[17px] font-bold text-text-primary">Complete your payment</h2>
            </div>
            <p className="text-sm text-text-secondary">
              Pay <span className="font-semibold text-text-primary">Rs.{price.toFixed(0)}</span> via
              the secure payment page. Your spot is reserved for 15 minutes.
            </p>
            <div className="mt-6 flex gap-3">
              {paymentLink && (
                <Button
                  variant="outline"
                  onClick={() => window.open(paymentLink, "_blank", "noopener,noreferrer")}
                  className="flex-1"
                >
                  Open payment page
                </Button>
              )}
              <Button onClick={handleDone} className="flex-1">
                View my ticket
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
