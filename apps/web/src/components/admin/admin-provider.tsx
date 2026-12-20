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
  type ApiResult,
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
  open: (returnFocusTo?: HTMLElement | null) => void;
  close: () => void;
  expireSession: () => void;
  getReturnFocusTarget: () => HTMLElement | null;
  signIn: (password: string) => Promise<boolean>;
  reauthenticate: (password: string) => Promise<ApiResult<string>>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
  trackSlowRequest: <T>(operation: () => Promise<T>) => Promise<T>;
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
  const returnFocusTargetRef = useRef<HTMLElement | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const activeSlowCountRef = useRef(0);

  const startSlowTimer = useCallback(() => {
    activeSlowCountRef.current += 1;
    if (activeSlowCountRef.current === 1) {
      clearTimeout(slowTimerRef.current);
      setSlowHint(false);
      slowTimerRef.current = setTimeout(() => {
        setSlowHint(true);
      }, SLOW_HINT_DELAY_MS);
    }
  }, []);

  const stopSlowTimer = useCallback(() => {
    activeSlowCountRef.current = Math.max(0, activeSlowCountRef.current - 1);
    if (activeSlowCountRef.current === 0) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = undefined;
      setSlowHint(false);
    }
  }, []);

  const trackSlowRequest = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      startSlowTimer();
      try {
        return await operation();
      } finally {
        stopSlowTimer();
      }
    },
    [startSlowTimer, stopSlowTimer],
  );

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

  const open = useCallback(
    (returnFocusTo?: HTMLElement | null) => {
      if (returnFocusTo !== undefined) {
        returnFocusTargetRef.current = returnFocusTo;
      } else if (document.activeElement instanceof HTMLElement) {
        returnFocusTargetRef.current = document.activeElement;
      }
      setIsOpen(true);
      if (statusRef.current === "idle" || statusRef.current === "error") {
        void checkSession();
      }
    },
    [checkSession],
  );

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const expireSession = useCallback(() => {
    wasOwnerRef.current = false;
    setCsrfToken(null);
    setSessionExpiredNote(true);
    setStatus("visitor");
  }, []);

  const getReturnFocusTarget = useCallback(
    () => returnFocusTargetRef.current,
    [],
  );

  const retry = useCallback(async () => {
    await checkSession();
  }, [checkSession]);

  const reauthenticate = useCallback(
    async (password: string): Promise<ApiResult<string>> => {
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
          return { ok: true, data: result.data.csrfToken };
        }

        const errKind: ApiErrorKind = result.ok ? "unexpected" : result.kind;
        setSignInError(errKind);
        return { ok: false, kind: errKind };
      } finally {
        setIsSubmitting(false);
        stopSlowTimer();
      }
    },
    [startSlowTimer, stopSlowTimer],
  );

  const signIn = useCallback(
    async (password: string): Promise<boolean> => {
      if (isSubmitting) {
        return false;
      }
      const result = await reauthenticate(password);
      return result.ok;
    },
    [isSubmitting, reauthenticate],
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

      if (
        !result.ok &&
        (result.kind === "network" || result.kind === "timeout")
      ) {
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
      expireSession,
      getReturnFocusTarget,
      signIn,
      reauthenticate,
      signOut,
      retry,
      trackSlowRequest,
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
      expireSession,
      getReturnFocusTarget,
      signIn,
      reauthenticate,
      signOut,
      retry,
      trackSlowRequest,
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
