"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  getFieldElementId,
  moveItem,
  removeItem,
  type FieldIssue,
} from "@/lib/form-utils";

export function ValidationErrorSummary({
  issues,
  onSelectIssue,
}: {
  issues: readonly FieldIssue[];
  onSelectIssue?: (path: string) => void;
}) {
  if (issues.length === 0) {
    return null;
  }

  const displayed = issues.slice(0, 10);

  return (
    <div
      role="alert"
      className="space-y-2 rounded-sm border border-accent/60 bg-accent/10 p-3.5 text-xs text-text"
    >
      <p className="font-mono uppercase tracking-wider text-accent">
        Please fix {issues.length === 1 ? "this issue" : `these ${issues.length} issues`} before saving:
      </p>
      <ul className="space-y-1">
        {displayed.map((issue, idx) => (
          <li key={`${issue.path}-${idx}`}>
            <button
              type="button"
              onClick={() => {
                onSelectIssue?.(issue.path);
                const focusTarget = () => {
                  const target = document.getElementById(
                    getFieldElementId(issue.path),
                  );
                  if (target) {
                    target.scrollIntoView({ behavior: "smooth", block: "center" });
                    target.focus();
                  }
                };
                if (onSelectIssue) {
                  window.requestAnimationFrame(focusTarget);
                } else {
                  focusTarget();
                }
              }}
              className="cursor-pointer text-left underline decoration-accent/60 underline-offset-2 hover:text-gold"
            >
              <span className="font-mono text-gold">
                {issue.label || issue.path}
              </span>
              : <span>{issue.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface BaseFieldProps {
  label: string;
  fieldPath: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
}

export interface TextFieldProps extends BaseFieldProps {
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email" | "url";
  placeholder?: string;
  maxLength?: number;
}

export function TextField({
  label,
  fieldPath,
  value,
  onChange,
  error,
  hint,
  required,
  disabled,
  type = "text",
  placeholder,
  maxLength,
}: TextFieldProps) {
  const inputId = getFieldElementId(fieldPath);
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy =
    [hint ? hintId : null, error ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block font-mono text-xs uppercase tracking-wider text-muted"
      >
        {label}
        {required && <span className="ml-1 text-accent">*</span>}
      </label>
      <input
        id={inputId}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted/50 focus:border-gold focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      />
      {hint && (
        <p id={hintId} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextAreaFieldProps extends BaseFieldProps {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  showCount?: boolean;
  placeholder?: string;
}

export function TextAreaField({
  label,
  fieldPath,
  value,
  onChange,
  error,
  hint,
  required,
  disabled,
  rows = 2,
  showCount = false,
  placeholder,
}: TextAreaFieldProps) {
  const textareaId = getFieldElementId(fieldPath);
  const errorId = `${textareaId}-error`;
  const hintId = `${textareaId}-hint`;
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  const describedBy =
    [hint ? hintId : null, error ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={textareaId}
          className="block font-mono text-xs uppercase tracking-wider text-muted"
        >
          {label}
          {required && <span className="ml-1 text-accent">*</span>}
        </label>
        {showCount && (
          <span className="font-mono text-[11px] text-muted">
            {value.length} chars
          </span>
        )}
      </div>
      <textarea
        ref={textareaRef}
        id={textareaId}
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="w-full resize-none overflow-hidden rounded-sm border border-border bg-bg px-3 py-2 text-sm leading-relaxed text-text placeholder:text-muted/50 focus:border-gold focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      />
      {hint && (
        <p id={hintId} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps extends BaseFieldProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  emptyOptionLabel?: string;
}

export function SelectField({
  label,
  fieldPath,
  value,
  onChange,
  options,
  emptyOptionLabel,
  error,
  hint,
  required,
  disabled,
}: SelectFieldProps) {
  const selectId = getFieldElementId(fieldPath);
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;
  const describedBy =
    [hint ? hintId : null, error ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={selectId}
        className="block font-mono text-xs uppercase tracking-wider text-muted"
      >
        {label}
        {required && <span className="ml-1 text-accent">*</span>}
      </label>
      <select
        id={selectId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text focus:border-gold focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        {emptyOptionLabel !== undefined && (
          <option value="">{emptyOptionLabel}</option>
        )}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {hint && (
        <p id={hintId} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

export interface ToggleFieldProps {
  label: string;
  fieldPath: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  error?: string;
  disabled?: boolean;
}

export function ToggleField({
  label,
  fieldPath,
  checked,
  onChange,
  description,
  error,
  disabled,
}: ToggleFieldProps) {
  const inputId = getFieldElementId(fieldPath);
  const descId = `${inputId}-desc`;
  const errorId = `${inputId}-error`;

  return (
    <div className="space-y-1">
      <div className="flex items-start gap-3">
        <input
          id={inputId}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={
            [description ? descId : null, error ? errorId : null]
              .filter(Boolean)
              .join(" ") || undefined
          }
          className="mt-1 h-4 w-4 cursor-pointer accent-gold disabled:cursor-not-allowed"
        />
        <div className="space-y-0.5">
          <label
            htmlFor={inputId}
            className="block cursor-pointer font-mono text-xs uppercase tracking-wider text-text"
          >
            {label}
          </label>
          {description && (
            <p id={descId} className="text-xs text-muted">
              {description}
            </p>
          )}
        </div>
      </div>
      {error && (
        <p id={errorId} className="text-xs text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

export interface StringListFieldProps {
  label: string;
  fieldPath: string;
  items: readonly string[];
  onChange: (next: string[]) => void;
  multiline?: boolean;
  addLabel?: string;
  hint?: string;
  errorsByPath: Record<string, string>;
  disabled?: boolean;
}

export function StringListField({
  label,
  fieldPath,
  items,
  onChange,
  multiline = false,
  addLabel = "Add item",
  hint,
  errorsByPath,
  disabled,
}: StringListFieldProps) {
  const listError = errorsByPath[fieldPath];
  const groupId = useId();

  return (
    <fieldset className="space-y-2.5" aria-describedby={hint ? `${groupId}-hint` : undefined}>
      <div className="flex items-center justify-between gap-2">
        <legend className="font-mono text-xs uppercase tracking-wider text-muted">
          {label} ({items.length})
        </legend>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...items, ""])}
          className="cursor-pointer rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold transition-colors hover:border-gold/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + {addLabel}
        </button>
      </div>

      {hint && (
        <p id={`${groupId}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}

      {listError && <p className="text-xs text-accent">{listError}</p>}

      {items.length === 0 ? (
        <p className="rounded-sm border border-dashed border-border px-3 py-2 text-xs text-muted">
          No items yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item, idx) => {
            const itemPath = `${fieldPath}.${idx}`;
            const itemError = errorsByPath[itemPath];
            const itemId = getFieldElementId(itemPath);

            return (
              <li
                key={itemPath}
                className="space-y-1.5 rounded-sm border border-border bg-bg/60 p-2.5"
              >
                <div className="flex items-start gap-2">
                  {multiline ? (
                    <textarea
                      id={itemId}
                      rows={3}
                      value={item}
                      disabled={disabled}
                      aria-label={`${label} item ${idx + 1}`}
                      aria-invalid={itemError ? true : undefined}
                      onChange={(event) => {
                        const next = [...items];
                        next[idx] = event.target.value;
                        onChange(next);
                      }}
                      className="min-w-0 flex-1 rounded-sm border border-border bg-bg px-3 py-2 text-sm leading-relaxed text-text focus:border-gold focus:outline-none disabled:opacity-60"
                    />
                  ) : (
                    <input
                      id={itemId}
                      type="text"
                      value={item}
                      disabled={disabled}
                      aria-label={`${label} item ${idx + 1}`}
                      aria-invalid={itemError ? true : undefined}
                      onChange={(event) => {
                        const next = [...items];
                        next[idx] = event.target.value;
                        onChange(next);
                      }}
                      className="min-w-0 flex-1 rounded-sm border border-border bg-bg px-3 py-1.5 text-sm text-text focus:border-gold focus:outline-none disabled:opacity-60"
                    />
                  )}

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={disabled || idx === 0}
                      aria-label={`Move ${label} item ${idx + 1} up`}
                      onClick={() => onChange(moveItem(items, idx, idx - 1))}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      disabled={disabled || idx === items.length - 1}
                      aria-label={`Move ${label} item ${idx + 1} down`}
                      onClick={() => onChange(moveItem(items, idx, idx + 1))}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Remove ${label} item ${idx + 1}`}
                      onClick={() => onChange(removeItem(items, idx))}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-accent hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {itemError && (
                  <p className="text-xs text-accent">{itemError}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

export interface ObjectListFieldProps<T> {
  label: string;
  fieldPath: string;
  items: readonly T[];
  onChange: (next: T[]) => void;
  createEmpty: () => T;
  isNonEmpty: (item: T) => boolean;
  renderItem: (
    item: T,
    index: number,
    updateItem: (nextItem: T) => void,
  ) => ReactNode;
  addLabel?: string;
  errorsByPath: Record<string, string>;
  disabled?: boolean;
}

export function ObjectListField<T>({
  label,
  fieldPath,
  items,
  onChange,
  createEmpty,
  isNonEmpty,
  renderItem,
  addLabel = "Add item",
  errorsByPath,
  disabled,
}: ObjectListFieldProps<T>) {
  const [confirmRemoveIdx, setConfirmRemoveIdx] = useState<number | null>(null);
  const listError = errorsByPath[fieldPath];

  return (
    <fieldset className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <legend className="font-mono text-xs uppercase tracking-wider text-muted">
          {label} ({items.length})
        </legend>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setConfirmRemoveIdx(null);
            onChange([...items, createEmpty()]);
          }}
          className="cursor-pointer rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold transition-colors hover:border-gold/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + {addLabel}
        </button>
      </div>

      {listError && <p className="text-xs text-accent">{listError}</p>}

      {items.length === 0 ? (
        <p className="rounded-sm border border-dashed border-border px-3 py-2 text-xs text-muted">
          No items yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item, idx) => {
            const isConfirming = confirmRemoveIdx === idx;
            return (
              <li
                key={`${fieldPath}-${idx}`}
                className="space-y-3 rounded-sm border border-border bg-bg/60 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                    #{idx + 1}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={disabled || idx === 0}
                      onClick={() => {
                        setConfirmRemoveIdx(null);
                        onChange(moveItem(items, idx, idx - 1));
                      }}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      disabled={disabled || idx === items.length - 1}
                      onClick={() => {
                        setConfirmRemoveIdx(null);
                        onChange(moveItem(items, idx, idx + 1));
                      }}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (!isNonEmpty(item)) {
                          setConfirmRemoveIdx(null);
                          onChange(removeItem(items, idx));
                          return;
                        }
                        setConfirmRemoveIdx(idx);
                      }}
                      className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-accent hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {isConfirming && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-accent/50 bg-accent/10 px-3 py-2 text-xs">
                    <span>Remove this item?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveIdx(null)}
                        className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-muted hover:text-text"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRemoveIdx(null);
                          onChange(removeItem(items, idx));
                        }}
                        className="cursor-pointer rounded-sm border border-accent bg-accent/20 px-2.5 py-1 font-mono text-[11px] text-text"
                      >
                        Confirm remove
                      </button>
                    </div>
                  </div>
                )}

                {renderItem(item, idx, (nextItem) => {
                  const next = [...items];
                  next[idx] = nextItem;
                  onChange(next);
                })}
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
