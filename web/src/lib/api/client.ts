import axios, { AxiosError } from "axios";
import { tokenStorage } from "./token-storage";
import type { ApiEnvelope, AuthResponse } from "./types";

const baseURL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000/api/v1";

export const apiClient = axios.create({
  baseURL,
  headers: { "Content-Type": "application/json" },
});

apiClient.interceptors.request.use((config) => {
  const token = tokenStorage.accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  const refreshToken = tokenStorage.refreshToken;
  if (!refreshToken) return false;

  try {
    const response = await axios.post<ApiEnvelope<AuthResponse>>(
      `${baseURL}/auth/refresh`,
      undefined,
      { headers: { Authorization: `Bearer ${refreshToken}` } },
    );
    tokenStorage.save(response.data.data.access_token, response.data.data.refresh_token);
    return true;
  } catch {
    tokenStorage.clear();
    return false;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && originalRequest && !originalRequest.headers?.["X-Retry"]) {
      refreshPromise ??= tryRefreshToken().finally(() => {
        refreshPromise = null;
      });
      const refreshed = await refreshPromise;
      if (refreshed) {
        originalRequest.headers = originalRequest.headers ?? {};
        originalRequest.headers["X-Retry"] = "1";
        originalRequest.headers.Authorization = `Bearer ${tokenStorage.accessToken}`;
        return apiClient.request(originalRequest);
      }
    }
    return Promise.reject(error);
  },
);

/** The API's machine-readable error code (e.g. COLLEGE_NOT_FOUND), if any. */
export function extractErrorCode(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const data = error.response?.data as { errorCode?: string } | undefined;
  return data?.errorCode;
}

export function extractErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string | string[] } | undefined;
    if (Array.isArray(data?.message)) return data.message.join(", ");
    if (typeof data?.message === "string") return data.message;
    if (error.message) return error.message;
  } else if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Something went wrong";
}
