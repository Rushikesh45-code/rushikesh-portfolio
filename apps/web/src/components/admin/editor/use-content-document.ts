"use client";

import { CONTENT_SCHEMAS, type ContentKey } from "@portfolio/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getContentDocument,
  putContentDocument,
  type ApiErrorKind,
} from "@/lib/api-client";
import {
  deepEqual,
  hasTodoString,
  mapIssuesToPaths,
  toFieldIssues,
  type FieldIssue,
} from "@/lib/form-utils";
import { useAdmin } from "../admin-provider";

export type EditorStatusChip =
  | "Saved"
  | "Unsaved changes"
  | "Saving..."
  | "Error";

export interface UseContentDocumentOptions<T> {
  normalize?: (value: T) => T;
}

const SAVED_REFRESH_MESSAGE =
  "Saved. The public site refreshes within a few seconds (up to a minute if instant refresh is not set up).";

function getSaveErrorText(kind: ApiErrorKind): string {
  switch (kind) {
    case "bad_request":
      return "Could not save. Refresh the page and sign in again.";
    case "rate_limited":
      return "Too many saves. Try again in a few minutes.";
    case "network":
    case "timeout":
      return "Can't reach the server. Your edits are still here; try saving again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function useContentDocument<T>(
  key: ContentKey,
  options: UseContentDocumentOptions<T> = {},
) {
  const { csrfToken, reauthenticate, trackSlowRequest } = useAdmin();
  const normalizeRef = useRef(options.normalize);
  normalizeRef.current = options.normalize;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ApiErrorKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [original, setOriginal] = useState<T | null>(null);
  const [draft, setDraftState] = useState<T | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [conflictVersion, setConflictVersion] = useState<number | null>(null);
  const [sessionExpiredForSave, setSessionExpiredForSave] = useState(false);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setIssues([]);
    setConflictVersion(null);
    setSaveErrorMessage(null);
    setSavedMessage(null);

    const res = await trackSlowRequest(() => getContentDocument(key));
    if (!res.ok) {
      setLoadError(res.kind);
      setLoading(false);
      return;
    }

    const schema = CONTENT_SCHEMAS[key];
    const parsed = schema.safeParse(res.data.data);
    if (!parsed.success) {
      setLoadError("unexpected");
      setLoading(false);
      return;
    }

    const typedData = parsed.data as T;
    setOriginal(structuredClone(typedData));
    setDraftState(structuredClone(typedData));
    setVersion(res.data.version);
    setUpdatedAt(res.data.updatedAt);
    setSessionExpiredForSave(false);
    setLoading(false);
  }, [key, trackSlowRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  const normalizedDraft = useMemo(() => {
    if (draft === null) return null;
    return normalizeRef.current ? normalizeRef.current(draft) : draft;
  }, [draft]);

  const dirty = useMemo(() => {
    if (normalizedDraft === null || original === null) {
      return false;
    }
    return !deepEqual(normalizedDraft, original);
  }, [normalizedDraft, original]);

  const hasTodoWarning = useMemo(() => hasTodoString(draft), [draft]);

  const issuesByPath = useMemo(() => mapIssuesToPaths(issues), [issues]);

  const setDraft = useCallback(
    (updater: T | ((prev: T) => T)) => {
      setDraftState((prev) => {
        if (prev === null) return prev;
        return typeof updater === "function"
          ? (updater as (p: T) => T)(prev)
          : updater;
      });
      setSavedMessage(null);
      setSaveErrorMessage(null);
      setConflictVersion(null);
      setIssues([]);
    },
    [],
  );

  const discardChanges = useCallback(() => {
    if (original === null) return;
    setDraftState(structuredClone(original));
    setIssues([]);
    setConflictVersion(null);
    setSessionExpiredForSave(false);
    setSaveErrorMessage(null);
    setSavedMessage(null);
  }, [original]);

  const performSave = useCallback(
    async (tokenToUse: string | null) => {
      if (draft === null || version === null) {
        return;
      }

      const candidate = normalizeRef.current
        ? normalizeRef.current(draft)
        : draft;
      const schema = CONTENT_SCHEMAS[key];
      const validated = schema.safeParse(candidate);

      if (!validated.success) {
        setIssues(toFieldIssues(validated.error.issues, candidate));
        setSaveErrorMessage("Fix the validation errors before saving.");
        setSavedMessage(null);
        return;
      }

      if (!tokenToUse) {
        setSessionExpiredForSave(true);
        setSaveErrorMessage(null);
        return;
      }

      setSaving(true);
      setIssues([]);
      setConflictVersion(null);
      setSaveErrorMessage(null);
      setSavedMessage(null);

      try {
        const res = await trackSlowRequest(() =>
          putContentDocument(key, validated.data, version, tokenToUse),
        );

        if (res.ok) {
          const savedData = validated.data as T;
          setOriginal(structuredClone(savedData));
          setDraftState(structuredClone(savedData));
          setVersion(res.data.version);
          setUpdatedAt(res.data.updatedAt);
          setSessionExpiredForSave(false);
          setSavedMessage(SAVED_REFRESH_MESSAGE);
          return;
        }

        if (res.kind === "validation_failed") {
          setIssues(toFieldIssues(res.details ?? [], candidate));
          setSaveErrorMessage("Server validation failed. Check the fields below.");
          return;
        }

        if (res.kind === "conflict") {
          setConflictVersion(res.currentVersion ?? version + 1);
          return;
        }

        if (res.kind === "unauthorized") {
          setSessionExpiredForSave(true);
          return;
        }

        setSaveErrorMessage(getSaveErrorText(res.kind));
      } finally {
        setSaving(false);
      }
    },
    [draft, key, trackSlowRequest, version],
  );

  const save = useCallback(async () => {
    await performSave(csrfToken);
  }, [csrfToken, performSave]);

  const reauthenticateAndRetrySave = useCallback(
    async (password: string): Promise<boolean> => {
      const authRes = await reauthenticate(password);
      if (!authRes.ok) {
        return false;
      }
      setSessionExpiredForSave(false);
      await performSave(authRes.data);
      return true;
    },
    [performSave, reauthenticate],
  );

  const dismissConflict = useCallback(() => {
    setConflictVersion(null);
  }, []);

  const markSessionExpired = useCallback(() => {
    setSessionExpiredForSave(true);
  }, []);

  const reloadLatest = useCallback(async () => {
    await load();
  }, [load]);

  const reloadAfterRestore = useCallback(async () => {
    await load();
    setSavedMessage(SAVED_REFRESH_MESSAGE);
  }, [load]);

  const statusChip: EditorStatusChip = useMemo(() => {
    if (saving) return "Saving...";
    if (
      loadError !== null ||
      issues.length > 0 ||
      conflictVersion !== null ||
      sessionExpiredForSave ||
      saveErrorMessage !== null
    ) {
      return "Error";
    }
    if (dirty) return "Unsaved changes";
    return "Saved";
  }, [
    conflictVersion,
    dirty,
    issues.length,
    loadError,
    saveErrorMessage,
    saving,
    sessionExpiredForSave,
  ]);

  return {
    loading,
    loadError,
    saving,
    original,
    draft,
    version,
    updatedAt,
    dirty,
    issues,
    issuesByPath,
    conflictVersion,
    sessionExpiredForSave,
    saveErrorMessage,
    savedMessage,
    hasTodoWarning,
    statusChip,
    load,
    setDraft,
    discardChanges,
    save,
    reauthenticateAndRetrySave,
    dismissConflict,
    markSessionExpired,
    reloadLatest,
    reloadAfterRestore,
  };
}
