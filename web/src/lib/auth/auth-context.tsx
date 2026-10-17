"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import * as authApi from "@/lib/api/auth";
import type { NewCollegeInput } from "@/lib/api/auth";
import { getPendingMembershipConfirmations } from "@/lib/api/activity-points";
import { extractErrorCode, extractErrorMessage } from "@/lib/api/client";
import { tokenStorage } from "@/lib/api/token-storage";
import { disablePush } from "@/lib/push";
import type { User, MembershipConfirmation } from "@/lib/api/types";

type AuthState =
  | { status: "loading" }
  | { status: "authenticated"; user: User }
  | { status: "unauthenticated" }
  /** `code` is the API's error code, e.g. COLLEGE_NOT_FOUND. */
  | { status: "error"; message: string; code?: string };

interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (credential: string, college?: NewCollegeInput) => Promise<void>;
  signUp: (input: {
    name: string;
    email: string;
    password: string;
    rollNumber?: string;
    college?: NewCollegeInput;
    acceptTerms: boolean;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  pendingMembershipConfirmations: MembershipConfirmation[];
  currentSemester: string;
  dismissMembershipModal: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getCurrentSemester(): string {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  // Jan-Jun = even semester of current year; Jul-Dec = odd semester of current year
  return month <= 6 ? `${year}-even` : `${year}-odd`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const [pendingMembershipConfirmations, setPendingMembershipConfirmations] =
    useState<MembershipConfirmation[]>([]);
  const currentSemester = getCurrentSemester();

  const checkMembershipConfirmations = useCallback(async () => {
    try {
      const confirmations = await getPendingMembershipConfirmations(currentSemester);
      if (confirmations.length > 0) {
        setPendingMembershipConfirmations(confirmations);
      }
    } catch {
      // non-critical — don't block login
    }
  }, [currentSemester]);


  useEffect(() => {
    async function restoreSession() {
      if (!tokenStorage.hasTokens) {
        setState({ status: "unauthenticated" });
        return;
      }
      try {
        const user = await authApi.getMe();
        setState({ status: "authenticated", user });
        if (user.role === "STUDENT") {
          void checkMembershipConfirmations();
        }
      } catch {
        setState({ status: "unauthenticated" });
      }
    }
    void restoreSession();
  }, [checkMembershipConfirmations]);

  const startSession = useCallback(async (signIn: () => Promise<void>) => {
    setState({ status: "loading" });
    try {
      await signIn();
      const user = await authApi.getMe();
      setState({ status: "authenticated", user });
      if (user.role === "STUDENT") {
        void checkMembershipConfirmations();
      }
    } catch (error) {
      setState({ status: "error", message: extractErrorMessage(error), code: extractErrorCode(error) });
    }
  }, [checkMembershipConfirmations]);

  const login = useCallback(
    (email: string, password: string) => startSession(() => authApi.login({ email, password })),
    [startSession],
  );

  const loginWithGoogle = useCallback(
    (credential: string, college?: NewCollegeInput) =>
      startSession(() => authApi.loginWithGoogle(credential, college)),
    [startSession],
  );

  const signUp = useCallback(
    async (input: { name: string; email: string; password: string; rollNumber?: string; college?: NewCollegeInput; acceptTerms: boolean }) => {
      setState({ status: "loading" });
      try {
        await authApi.signUp(input);
        await authApi.login({ email: input.email, password: input.password });
        const user = await authApi.getMe();
        setState({ status: "authenticated", user });
      } catch (error) {
        setState({ status: "error", message: extractErrorMessage(error), code: extractErrorCode(error) });
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    // This browser should stop getting the signed-out person's notifications.
    await disablePush().catch(() => {});
    await authApi.logout();
    setPendingMembershipConfirmations([]);
    setState({ status: "unauthenticated" });
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const user = await authApi.getMe();
      setState({ status: "authenticated", user });
    } catch {
      // silently fail - keep current state
    }
  }, []);

  const dismissMembershipModal = useCallback(() => {
    setPendingMembershipConfirmations([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        state,
        login,
        loginWithGoogle,
        signUp,
        logout,
        refreshUser,
        pendingMembershipConfirmations,
        currentSemester,
        dismissMembershipModal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
