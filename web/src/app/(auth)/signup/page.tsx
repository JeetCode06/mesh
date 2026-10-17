"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/button";
import { useMeta } from "@/lib/meta/meta-context";
import { AddCollegeForm } from "@/components/add-college-form";
import type { NewCollegeInput } from "@/lib/api/auth";

export default function SignUpPage() {
  const { state, signUp } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [rollNumber, setRollNumber] = useState("");

  useEffect(() => {
    if (state.status === "authenticated") router.replace("/dashboard");
  }, [state.status, router]);

  // Back from the "Add your college" step, to edit the email.
  const [editing, setEditing] = useState(false);

  function submit(college?: NewCollegeInput) {
    setEditing(false);
    void signUp({ name, email, password, rollNumber: rollNumber || undefined, college, acceptTerms: agreed });
  }

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    submit();
  }

  const loading = state.status === "loading";
  const needsCollege = !editing && state.status === "error" && state.code === "COLLEGE_NOT_FOUND";

  // Deployments can turn passwords off and use Google sign-in only.
  if (meta && !meta.auth.password_enabled) {
    return (
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-text-primary">
            No sign-up needed
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            Sign in with your {meta.college?.short_name ?? "college"} Google account and your Mesh account is created for you.
          </p>
          <Link href="/login" className="mt-6 inline-block font-medium text-primary">
            Go to sign in
          </Link>
        </div>
      </main>
    );
  }

  if (needsCollege) {
    return (
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <AddCollegeForm
            domain={email.split("@")[1]?.toLowerCase() ?? null}
            loading={loading}
            onSubmit={(college) => submit(college)}
            onCancel={() => setEditing(true)}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-1 items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-text-primary">
          Create your account
        </h1>
        <p className="mt-1.5 text-sm text-text-secondary">
          Use your college email to sign up.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-4">
          <TextField
            id="name"
            label="Full name"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            id="email"
            label="College email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <div>
            <TextField
              id="password"
              label="Password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="mt-1.5 text-xs text-text-secondary">
              At least 12 characters, with 2 of: uppercase, lowercase, digit, special character.
            </p>
          </div>
          <TextField
            id="rollNumber"
            label="Roll number (optional)"
            autoComplete="off"
            value={rollNumber}
            onChange={(e) => setRollNumber(e.target.value)}
          />

          <label className="flex items-start gap-2.5 text-sm text-text-secondary">
            <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              I agree to the{" "}
              <Link href="/terms" target="_blank" className="font-medium text-primary">terms</Link> and the{" "}
              <Link href="/privacy" target="_blank" className="font-medium text-primary">privacy policy</Link>.
            </span>
          </label>

          {state.status === "error" && state.code !== "COLLEGE_NOT_FOUND" && (
            <p className="text-sm text-red-600" role="alert">
              {state.message}
            </p>
          )}

          <Button type="submit" loading={loading} className="mt-2">
            Sign up
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-text-secondary">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-primary">
            Log in
          </Link>
        </p>
      </div>
    </main>
  );
}
