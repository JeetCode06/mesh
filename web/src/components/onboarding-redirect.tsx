"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";

const ONBOARD_EXEMPT = ["/login", "/signup", "/onboard", "/judge"];

export function OnboardingRedirect() {
  const { state } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (
      state.status === "authenticated" &&
      !state.user.onboarding_completed &&
      !ONBOARD_EXEMPT.some((p) => pathname.startsWith(p))
    ) {
      router.replace("/onboard");
    }
  }, [state, router, pathname]);

  return null;
}
