import { apiClient } from "./client";
import { tokenStorage } from "./token-storage";
import type { ApiEnvelope, AuthResponse, User } from "./types";

/** A college Mesh doesn't know yet, described by the first student from it. */
export interface NewCollegeInput {
  name: string;
  short_name: string;
  city: string;
  state: string;
}

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
  rollNumber?: string;
  college?: NewCollegeInput;
  /** They ticked the box agreeing to the terms and privacy policy. */
  acceptTerms: boolean;
}): Promise<void> {
  await apiClient.post("/auth/signup", {
    name: input.name,
    email: input.email,
    password: input.password,
    accept_terms: input.acceptTerms,
    ...(input.rollNumber ? { roll_number: input.rollNumber } : {}),
    ...(input.college ? { college: input.college } : {}),
  });
}

type SignInResult = AuthResponse | { requires2fa: true; temp_token: string };

function saveSession(result: SignInResult): void {
  if ("requires2fa" in result) {
    throw new Error("This account uses two-factor sign-in, which the web app does not support yet.");
  }
  tokenStorage.save(result.access_token, result.refresh_token);
}

export async function login(input: { email: string; password: string }): Promise<void> {
  const response = await apiClient.post<ApiEnvelope<SignInResult>>("/auth/login", input);
  saveSession(response.data.data);
}

/** Signs in with the ID token Google Identity Services hands the page. */
export async function loginWithGoogle(credential: string, college?: NewCollegeInput): Promise<void> {
  const response = await apiClient.post<ApiEnvelope<SignInResult>>("/auth/google", {
    credential,
    ...(college ? { college } : {}),
  });
  saveSession(response.data.data);
}

export async function getMe(): Promise<User> {
  const response = await apiClient.get<ApiEnvelope<User>>("/auth/me");
  return response.data.data;
}

export async function verifyEmail(otp: string): Promise<void> {
  await apiClient.post("/auth/verify-email", { otp });
}

export async function resendVerification(): Promise<void> {
  await apiClient.post("/auth/resend-verification");
}

export async function logout(): Promise<void> {
  try {
    await apiClient.post("/auth/logout");
  } catch {
    // best-effort server-side invalidation; always clear locally
  } finally {
    tokenStorage.clear();
  }
}
