"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import * as authApi from "@/lib/api/auth";
import { extractErrorMessage } from "@/lib/api/client";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/button";

export default function DashboardPage() {
  const { state, logout, refreshUser } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  if (state.status !== "authenticated") {
    return (
      <main className="flex flex-1 items-center justify-center">
        <p className="text-sm text-text-secondary">Loading...</p>
      </main>
    );
  }

  const { user } = state;

  return (
    <main className="flex-1">
      {/* Hero card */}
      <div className="bg-navy px-5 py-8">
        <div className="mx-auto max-w-lg flex items-start justify-between">
          <div>
            <p className="text-sm text-white/50 font-medium">Welcome back</p>
            <h1 className="mt-0.5 text-[26px] font-bold text-white leading-tight tracking-tight">
              {user.name}
            </h1>
            <p className="mt-1 text-sm text-white/60">{user.email}</p>
          </div>
          <button
            onClick={() => void logout()}
            className="text-xs font-medium text-white/50 hover:text-white/80 transition mt-1"
          >
            Log out
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="mx-auto max-w-lg px-5 py-6 flex flex-col gap-6">
        {/* Profile card */}
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] overflow-hidden">
          <div className="px-4 py-3 border-b border-divider">
            <p className="text-xs font-medium text-text-secondary uppercase tracking-widest">Account</p>
          </div>
          <Row label="Role" value={user.role} />
          <Row label="Verified" value={user.is_verified ? "Yes" : "No"} highlight={!user.is_verified} />
        </div>

        {!user.is_verified && <VerifyEmailForm onVerified={refreshUser} />}
      </div>
    </main>
  );
}

function Row({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex justify-between items-center px-4 py-3.5 border-b border-divider last:border-0">
      <span className="text-sm text-text-secondary">{label}</span>
      <span className={`text-sm font-medium ${highlight ? "text-[#D32F2F]" : "text-text-primary"}`}>
        {value}
      </span>
    </div>
  );
}

function VerifyEmailForm({ onVerified }: { onVerified: () => Promise<void> }) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await authApi.verifyEmail(otp);
      await onVerified();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError(null);
    try {
      await authApi.resendVerification();
      setSent(true);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="h-2 w-2 rounded-full bg-primary shrink-0" />
        <p className="text-sm font-semibold text-text-primary">Verify your email</p>
      </div>
      <p className="text-sm text-text-secondary mb-4">
        Enter the 6-digit OTP sent to your inbox.{sent && " A new code was sent."}
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <TextField
          id="otp"
          label="One-time code"
          inputMode="numeric"
          maxLength={6}
          placeholder="000000"
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          required
        />
        {error && (
          <p className="text-sm text-red-600" role="alert">{error}</p>
        )}
        <div className="flex items-center gap-4">
          <Button type="submit" loading={loading} className="!h-11 !w-auto px-6 !rounded-xl">
            Verify
          </Button>
          <button
            type="button"
            onClick={() => void handleResend()}
            className="text-sm font-medium text-primary hover:opacity-70 transition"
          >
            Resend code
          </button>
        </div>
      </form>
    </div>
  );
}
