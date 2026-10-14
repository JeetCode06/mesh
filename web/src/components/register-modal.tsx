"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { initiateUpiPayment } from "@/lib/api/registrations";
import { registerForEvent } from "@/lib/api/events";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { FormFields, firstMissing } from "@/components/form-fields";
import { UpiPayPanel } from "@/components/upi-pay-panel";
import type { Event, FormAnswers } from "@/lib/api/types";

type Step = "form" | "pay" | "upi" | "done";

/**
 * Registering for an event: answer its questions (if any), then confirm.
 * Events that need approval leave the registration waiting for organisers;
 * full events put the person on the waitlist.
 */
export function RegisterModal({ event, onClose }: { event: Event; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const isFree = Number(event.price) === 0;
  const questions = event.registration_form ?? [];

  const [step, setStep] = useState<Step>("form");
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<{ title: string; body: string; ticketId?: string } | null>(null);
  const [paymentLink, setPaymentLink] = useState<string | null>(null);
  const [registrationId, setRegistrationId] = useState<string | null>(null);
  const inflight = useRef(false);

  async function handleRegister() {
    const missing = firstMissing(questions, answers);
    if (missing) { toast(`"${missing.label}" is required.`, "error"); return; }
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    try {
      const result = await registerForEvent(event.id, questions.length ? answers : undefined);

      if ("position" in result) {
        setOutcome({ title: "You're on the waitlist", body: `${result.message} You're number ${result.position}.` });
        setStep("done");
        return;
      }
      setRegistrationId(result.id);
      if (result.status === "AWAITING_APPROVAL") {
        setOutcome({
          title: "Request sent",
          body: "The organisers review each registration. You'll find the decision under Tickets.",
          ticketId: result.id,
        });
        setStep("done");
        return;
      }
      if (result.status === "CONFIRMED") {
        toast("You're registered!", "success");
        router.push(`/tickets/${result.id}`);
        return;
      }
      // Paid straight to the club over UPI, checked by its treasurer.
      if (result.status === "PENDING_PAYMENT" && result.payment_method === "UPI") {
        setStep("upi");
        return;
      }
      // Paid through Razorpay, where the server has it set up.
      const upi = await initiateUpiPayment(result.id);
      setPaymentLink(upi.payment_link);
      setStep("pay");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setLoading(false);
      inflight.current = false;
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 pb-8">
        {step === "form" && (
          <>
            <h2 className="text-[18px] font-bold text-text-primary">
              {event.requires_approval ? "Apply to attend" : isFree ? "Register" : `Register · Rs.${Number(event.price).toFixed(0)}`}
            </h2>
            <p className="mt-1.5 text-sm text-text-secondary">
              {event.requires_approval
                ? "The organisers review each registration before confirming."
                : isFree
                  ? "Your ticket's QR code will be in Tickets and in your email."
                  : "You'll pay the club after confirming."}
            </p>
            {questions.length > 0 && (
              <div className="mt-5">
                <FormFields questions={questions} value={answers} onChange={setAnswers} />
              </div>
            )}
            <div className="mt-6 flex gap-3">
              <Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
              <Button onClick={() => void handleRegister()} loading={loading} className="flex-1">
                {event.requires_approval ? "Send request" : isFree ? "Confirm" : "Continue to pay"}
              </Button>
            </div>
          </>
        )}

        {step === "done" && outcome && (
          <>
            <h2 className="text-[18px] font-bold text-text-primary">{outcome.title}</h2>
            <p className="mt-1.5 text-sm text-text-secondary">{outcome.body}</p>
            <div className="mt-6 flex gap-3">
              <Button variant="outline" onClick={onClose} className="flex-1">Close</Button>
              <Button onClick={() => router.push(outcome.ticketId ? `/tickets/${outcome.ticketId}` : "/tickets")} className="flex-1">
                View tickets
              </Button>
            </div>
          </>
        )}

        {step === "upi" && registrationId && (
          <>
            <h2 className="text-[17px] font-bold text-text-primary">Pay to confirm your seat</h2>
            <p className="mt-1.5 mb-4 text-sm text-text-secondary">
              The money goes straight to the club. You can also finish this later from Tickets.
            </p>
            <UpiPayPanel registrationId={registrationId} onChange={(p) => !p && onClose()} />
            <div className="mt-4">
              <Button variant="outline" onClick={() => router.push(`/tickets/${registrationId}`)}>
                Go to my ticket
              </Button>
            </div>
          </>
        )}

        {step === "pay" && (
          <>
            <h2 className="text-[17px] font-bold text-text-primary">Complete your payment</h2>
            <p className="mt-1.5 text-sm text-text-secondary">
              Pay <span className="font-semibold text-text-primary">Rs.{Number(event.price).toFixed(0)}</span> to confirm your seat.
            </p>
            <div className="mt-6 flex gap-3">
              {paymentLink && (
                <Button variant="outline" onClick={() => window.open(paymentLink, "_blank", "noopener,noreferrer")} className="flex-1">
                  Open payment page
                </Button>
              )}
              <Button onClick={() => router.push(registrationId ? `/tickets/${registrationId}` : "/tickets")} className="flex-1">
                View my ticket
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
