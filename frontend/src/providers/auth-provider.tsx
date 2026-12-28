"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { setAuthFailureListener } from "@/lib/api-client";
import { clearAccessToken, getAccessToken } from "@/lib/token-store";
import { authService } from "@/services/auth.service";
import type { LoginPayload, RegisterPayload, User } from "@/types/auth";

export interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  setUser: (user: User | null) => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AUTH_ME_QUERY_KEY = ["auth", "me"] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUserState] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const setUser = useCallback(
    (nextUser: User | null) => {
      setUserState(nextUser);
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, nextUser);
    },
    [queryClient]
  );

  const clearAuthState = useCallback(() => {
    clearAccessToken();
    setUserState(null);
    queryClient.removeQueries({ queryKey: AUTH_ME_QUERY_KEY });
  }, [queryClient]);

  useEffect(() => {
    setAuthFailureListener(() => {
      clearAuthState();
    });
    return () => {
      setAuthFailureListener(null);
    };
  }, [clearAuthState]);

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      try {
        let token = getAccessToken();
        if (!token) {
          token = await authService.refresh();
        }
        if (token) {
          const currentUser = await authService.getCurrentUser();
          if (active) {
            setUser(currentUser);
          }
        } else if (active) {
          clearAuthState();
        }
      } catch {
        if (active) {
          clearAuthState();
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, [clearAuthState, setUser]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<User> => {
      const data = await authService.login(payload);
      setUser(data.user);
      return data.user;
    },
    [setUser]
  );

  const register = useCallback(async (payload: RegisterPayload): Promise<User> => {
    const res = await authService.register(payload);
    if (!res.data?.user) {
      throw new Error(res.message || "Registration failed.");
    }
    return res.data.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout();
    } finally {
      clearAuthState();
    }
  }, [clearAuthState]);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const currentUser = await authService.getCurrentUser();
      setUser(currentUser);
      return currentUser;
    } catch {
      clearAuthState();
      return null;
    }
  }, [clearAuthState, setUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    [user, isLoading, login, register, logout, refreshUser, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
