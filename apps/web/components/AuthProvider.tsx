"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiError, authApi, HTTP_STATUS } from "@/lib/api";
import { disconnectSocket } from "@/lib/socket";
import type { AuthUser, LoginPayload } from "@/lib/types";

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  error: string | null;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getSafeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const currentUser = await authApi.me();
      setUser(currentUser);
      setError(null);
      return currentUser;
    } catch (err) {
      setUser(null);
      if (err instanceof ApiError && err.status === HTTP_STATUS.UNAUTHORIZED) {
        setError(null);
      } else {
        setError(getSafeErrorMessage(err, "Unable to verify your session."));
      }
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      try {
        const currentUser = await authApi.me();
        if (!active) return;
        setUser(currentUser);
        setError(null);
      } catch (err) {
        if (!active) return;
        setUser(null);
        if (err instanceof ApiError && err.status === HTTP_STATUS.UNAUTHORIZED) {
          setError(null);
        } else {
          setError(getSafeErrorMessage(err, "Unable to verify your session."));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void hydrateSession();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<AuthUser> => {
    setError(null);
    try {
      const loggedInUser = await authApi.login(payload);
      setUser(loggedInUser);
      return loggedInUser;
    } catch (err) {
      const message = getSafeErrorMessage(
        err,
        "Sign in failed. Please check your credentials and try again."
      );
      setError(message);
      throw err;
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } finally {
      disconnectSocket();
      setUser(null);
      setError(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      error,
      login,
      logout,
      refreshUser,
      clearError,
    }),
    [user, isLoading, error, login, logout, refreshUser, clearError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
