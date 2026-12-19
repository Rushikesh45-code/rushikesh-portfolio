"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getMe,
  login,
  logout,
  type ApiErrorKind,
} from "@/lib/api-client";

export type AdminStatus = "idle" | "checking" | "visitor" | "owner" | "error";

interface AdminContextValue {
  status: AdminStatus;
  csrfToken: string | null;
  isOpen: boolean;
  slowHint: boolean;
  isSubmitting: boolean;
  signInError: ApiErrorKind | null;
  sessionExpiredNote: boolean;
  signOutFailedNote: boolean;
  open: () => void;
  close: () => void;
  signIn: (password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
}

const SLOW_HINT_DELAY_MS = 4000;

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminStatus>("idle");
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [slowHint, setSlowHint] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signInError, setSignInError] = useState<ApiErrorKind | null>(null);
  const [sessionExpiredNote, setSessionExpiredNote] = useState(false);
  const [signOutFailedNote, setSignOutFailedNote] = useState(false);

  const statusRef = useRef<AdminStatus>("idle");
  statusRef.current = status;

  const wasOwnerRef = useRef(false);
  const inFlightCheckRef = useRef(false);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const startSlowTimer = useCallback(() => {
    clearTimeout(slowTimerRef.current);
    setSlowHint(false);
    slowTimerRef.current = setTimeout(() => {
      setSlowHint(true);
    }, SLOW_HINT_DELAY_MS);
  }, []);

  const stopSlowTimer = useCallback(() => {
    clearTimeout(slowTimerRef.current);
    slowTimerRef.current = undefined;
    setSlowHint(false);
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(slowTimerRef.current);
    };
  }, []);

  const checkSession = useCallback(async () => {
    if (inFlightCheckRef.current) {
      return;
    }
    inFlightCheckRef.current = true;
    setStatus("checking");
    setSignInError(null);
    startSlowTimer();

    try {
      const result = await getMe();
      if (!result.ok) {
        setCsrfToken(null);
        setStatus("error");
        return;
      }

      if (result.data.isOwner) {
        wasOwnerRef.current = true;
        setSessionExpiredNote(false);
        setSignOutFailedNote(false);
        setCsrfToken(result.data.csrfToken);
        setStatus("owner");
        return;
      }

      setCsrfToken(null);
      if (wasOwnerRef.current) {
        wasOwnerRef.current = false;
        setSessionExpiredNote(true);
      }
      setStatus("visitor");
    } finally {
      inFlightCheckRef.current = false;
      stopSlowTimer();
    }
  }, [startSlowTimer, stopSlowTimer]);

  const open = useCallback(() => {
    setIsOpen(true);
    if (statusRef.current === "idle" || statusRef.current === "error") {
      void checkSession();
    }
  }, [checkSession]);

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const retry = useCallback(async () => {
    await checkSession();
  }, [checkSession]);

  const signIn = useCallback(
    async (password: string): Promise<boolean> => {
      if (isSubmitting) {
        return false;
      }

      setIsSubmitting(true);
      setSignInError(null);
      setSessionExpiredNote(false);
      setSignOutFailedNote(false);
      startSlowTimer();

      try {
        const result = await login(password);
        if (result.ok && result.data.isOwner) {
          wasOwnerRef.current = true;
          setCsrfToken(result.data.csrfToken);
          setStatus("owner");
          return true;
        }

        const errKind: ApiErrorKind = result.ok ? "unexpected" : result.kind;
        setSignInError(errKind);
        return false;
      } finally {
        setIsSubmitting(false);
        stopSlowTimer();
      }
    },
    [isSubmitting, startSlowTimer, stopSlowTimer],
  );

  const signOut = useCallback(async () => {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setSignInError(null);
    setSessionExpiredNote(false);
    setSignOutFailedNote(false);
    startSlowTimer();

    try {
      const result = await logout(csrfToken ?? "");
      wasOwnerRef.current = false;
      setCsrfToken(null);
      setStatus("visitor");

      if (!result.ok && (result.kind === "network" || result.kind === "timeout")) {
        setSignOutFailedNote(true);
      }
    } finally {
      setIsSubmitting(false);
      stopSlowTimer();
    }
  }, [csrfToken, isSubmitting, startSlowTimer, stopSlowTimer]);

  const value = useMemo<AdminContextValue>(
    () => ({
      status,
      csrfToken,
      isOpen,
      slowHint,
      isSubmitting,
      signInError,
      sessionExpiredNote,
      signOutFailedNote,
      open,
      close,
      signIn,
      signOut,
      retry,
    }),
    [
      status,
      csrfToken,
      isOpen,
      slowHint,
      isSubmitting,
      signInError,
      sessionExpiredNote,
      signOutFailedNote,
      open,
      close,
      signIn,
      signOut,
      retry,
    ],
  );

  return (
    <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
  );
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdmin must be used within AdminProvider");
  }
  return ctx;
}
