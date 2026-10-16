"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useMeta } from "@/lib/meta/meta-context";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/button";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { AddCollegeForm } from "@/components/add-college-form";

export default function LoginPage() {
  const { state, login, loginWithGoogle } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Kept so sign-in can be retried once a new college has been described.
  const [credential, setCredential] = useState<string | null>(null);
  const [backFromCollege, setBackFromCollege] = useState(false);

  useEffect(() => {
    if (state.status === "authenticated") router.replace("/dashboard");
  }, [state.status, router]);

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    void login(email, password);
  }

  const loading = state.status === "loading";
  const needsCollege =
    !backFromCollege && credential !== null && state.status === "error" && state.code === "COLLEGE_NOT_FOUND";
  const googleClientId = meta?.auth.google_client_id ?? null;
  const passwordEnabled = meta?.auth.password_enabled ?? true;
  const collegeName = meta?.college?.short_name;

  if (needsCollege && credential) {
    return (
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <AddCollegeForm
            domain={googleEmailDomain(credential)}
            loading={loading}
            onSubmit={(college) => void loginWithGoogle(credential, college)}
            onCancel={() => setBackFromCollege(true)}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-1 items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-text-primary">
          Welcome back
        </h1>
        <p className="mt-1.5 text-sm text-text-secondary">
          {collegeName ? `Sign in with your ${collegeName} account.` : "Sign in to Mesh."}
        </p>

        {googleClientId && (
          <div className="mt-8">
            <GoogleSignInButton
              clientId={googleClientId}
              // A Mesh set up for one college narrows Google to its domain.
              hostedDomain={meta?.college?.email_domains[0]}
              onCredential={(c) => {
                setCredential(c);
                setBackFromCollege(false);
                void loginWithGoogle(c);
              }}
            />
          </div>
        )}

        {googleClientId && passwordEnabled && (
          <div className="my-6 flex items-center gap-3 text-xs text-text-secondary">
            <span className="h-px flex-1 bg-divider" />
            or with a password
            <span className="h-px flex-1 bg-divider" />
          </div>
        )}

        {state.status === "error" && !passwordEnabled && (
          <p className="mt-4 text-sm text-red-600" role="alert">
            {state.message}
          </p>
        )}

        {passwordEnabled && (
          <form onSubmit={handleSubmit} className={`${googleClientId ? "" : "mt-8 "}flex flex-col gap-4`}>
            <TextField
              id="email"
              label="Email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {state.status === "error" && (
              <p className="text-sm text-red-600" role="alert">
                {state.message}
              </p>
            )}

            <Button type="submit" loading={loading} className="mt-2">
              Log in
            </Button>
          </form>
        )}

        {passwordEnabled && (
          <p className="mt-6 text-center text-sm text-text-secondary">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="font-medium text-primary">
              Sign up
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}

/** The email domain inside a Google ID token, to show who's adding which college. */
function googleEmailDomain(token: string): string | null {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(part + "=".repeat((4 - (part.length % 4)) % 4))) as { email?: string };
    return payload.email?.split("@")[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}
