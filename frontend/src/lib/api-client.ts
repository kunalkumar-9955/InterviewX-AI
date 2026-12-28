import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

import { clearAccessToken, getAccessToken, setAccessToken } from "@/lib/token-store";
import type { ApiResponse, RefreshResponseData } from "@/types/auth";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";

export function resolveApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const pageHost = window.location.hostname;
    if (pageHost === "127.0.0.1" && API_BASE_URL.includes("://localhost")) {
      return API_BASE_URL.replace("://localhost", "://127.0.0.1");
    }
    if (pageHost === "localhost" && API_BASE_URL.includes("://127.0.0.1")) {
      return API_BASE_URL.replace("://127.0.0.1", "://localhost");
    }
  }
  return API_BASE_URL;
}

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const AUTH_BYPASS_PATHS = [
  "/auth/login/",
  "/auth/register/",
  "/auth/token/refresh/",
  "/auth/logout/",
];

type AuthFailureListener = () => void;
let authFailureListener: AuthFailureListener | null = null;

export function setAuthFailureListener(listener: AuthFailureListener | null): void {
  authFailureListener = listener;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    Accept: "application/json",
  },
});

const refreshClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    Accept: "application/json",
  },
});

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = refreshClient
      .post<ApiResponse<RefreshResponseData>>("/auth/token/refresh/", undefined, {
        baseURL: resolveApiBaseUrl(),
      })
      .then((response) => {
        const nextAccess = response.data?.data?.access ?? null;
        setAccessToken(nextAccess);
        return nextAccess;
      })
      .catch(() => {
        clearAccessToken();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  config.baseURL = resolveApiBaseUrl();
  const token = getAccessToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiResponse<unknown>>) => {
    const originalRequest = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url || "";

    const isAuthBypass = AUTH_BYPASS_PATHS.some((path) => requestUrl.includes(path));

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthBypass) {
      originalRequest._retry = true;
      const newAccessToken = await refreshAccessToken();

      if (newAccessToken) {
        originalRequest.headers = originalRequest.headers ?? {};
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(originalRequest);
      }

      clearAccessToken();
      if (authFailureListener) {
        authFailureListener();
      }
    }

    return Promise.reject(error);
  }
);

export interface ExtractedApiError {
  message: string;
  fieldErrors: Record<string, string>;
}

export function extractApiError(error: unknown, fallback = "Something went wrong."): ExtractedApiError {
  if (!axios.isAxiosError(error)) {
    return { message: fallback, fieldErrors: {} };
  }

  const payload = error.response?.data as ApiResponse<unknown> | undefined;
  const fieldErrors: Record<string, string> = {};

  if (payload?.errors && typeof payload.errors === "object") {
    for (const [key, value] of Object.entries(payload.errors)) {
      if (Array.isArray(value) && value.length > 0) {
        fieldErrors[key] = String(value[0]);
      } else if (typeof value === "string" && value.trim()) {
        fieldErrors[key] = value;
      }
    }
  }

  const firstFieldMessage =
    fieldErrors.detail || fieldErrors.non_field_errors || Object.values(fieldErrors)[0];
  const message =
    payload?.message && payload.message !== "Validation failed"
      ? payload.message
      : firstFieldMessage || payload?.message || error.message || fallback;

  return { message, fieldErrors };
}
