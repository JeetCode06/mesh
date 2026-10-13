import { apiClient } from "./client";
import { tokenStorage } from "./token-storage";
import type { ApiEnvelope, AuthResponse, User } from "./types";

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
  rollNumber?: string;
}): Promise<void> {
  await apiClient.post("/auth/signup", {
    name: input.name,
    email: input.email,
    password: input.password,
    ...(input.rollNumber ? { roll_number: input.rollNumber } : {}),
  });
}

export async function login(input: { email: string; password: string }): Promise<void> {
  const response = await apiClient.post<ApiEnvelope<AuthResponse>>("/auth/login", input);
  tokenStorage.save(response.data.data.access_token, response.data.data.refresh_token);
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
