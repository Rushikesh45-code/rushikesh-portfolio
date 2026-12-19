"use client";

import type {
  Certificate,
  CertificateBreakdownItem,
  CertificatesFile,
} from "@portfolio/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  moveItem,
  normalizeCertificatesFileForSave,
  removeItem,
  slugify,
} from "@/lib/form-utils";
import { EditorShell } from "./editor-shell";
import {
  ObjectListField,
  SelectField,
  TextAreaField,
  TextField,
} from "./fields";
import { useContentDocument } from "./use-content-document";

interface CertificatesEditorProps {
  discardConfirmOpen: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onRequestBack: () => void;
  onRequestClose: () => void;
  onKeepEditing: () => void;
  onConfirmDiscardAndLeave: () => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
}

const KIND_OPTIONS = [
  { value: "participation", label: "Participation" },
  { value: "course", label: "Course" },
] as const;

const STATUS_OPTIONS = [
  { value: "confirmed", label: "Confirmed" },
  { value: "unconfirmed", label: "Unconfirmed" },
] as const;

function makeUniqueId(base: string, existingIds: ReadonlySet<string>): string {
  const cleanBase = slugify(base) || "certificate";
  if (!existingIds.has(cleanBase)) {
    return cleanBase;
  }
  let counter = 2;
  while (existingIds.has(`${cleanBase}-${counter}`)) {
    counter += 1;
  }
  return `${cleanBase}-${counter}`;
}

export function CertificatesEditor({
  discardConfirmOpen,
  onDirtyChange,
  onRequestBack,
  onRequestClose,
  onKeepEditing,
  onConfirmDiscardAndLeave,
  closeButtonRef,
  titleId,
}: CertificatesEditorProps) {
  const doc = useContentDocument<CertificatesFile>("certificates", {
    normalize: normalizeCertificatesFileForSave,
  });

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);
  const [newTempIds, setNewTempIds] = useState<Set<string>>(() => new Set());
  const counterRef = useRef(0);

  useEffect(() => {
    onDirtyChange(doc.dirty);
  }, [doc.dirty, onDirtyChange]);

  useEffect(() => {
    if (!doc.dirty) {
      setNewTempIds(new Set());
    }
  }, [doc.dirty, doc.version]);

  const certificates = useMemo(
    () => doc.draft?.certificates ?? [],
    [doc.draft],
  );
  const safeSelectedIndex =
    certificates.length === 0
      ? -1
      : Math.min(Math.max(0, selectedIndex), certificates.length - 1);
  const selectedCert =
    safeSelectedIndex >= 0 ? certificates[safeSelectedIndex] : undefined;

  const errors = doc.issuesByPath;

  function updateSelectedCertificate(
    updater: (current: Certificate) => Certificate,
  ) {
    if (safeSelectedIndex < 0) return;
    doc.setDraft((prev) => {
      const current = prev.certificates[safeSelectedIndex];
      if (!current) return prev;
      const next = [...prev.certificates];
      next[safeSelectedIndex] = updater(current);
      return { ...prev, certificates: next };
    });
  }

  function handleAddCertificate() {
    counterRef.current += 1;
    const existingIds = new Set(certificates.map((c) => c.id));
    const tempId = makeUniqueId(`certificate-${counterRef.current}`, existingIds);

    const newCert: Certificate = {
      id: tempId,
      title: "",
      status: "unconfirmed",
    };

    const nextIdx = certificates.length;
    setNewTempIds((prev) => new Set(prev).add(tempId));
    doc.setDraft((prev) => ({
      ...prev,
      certificates: [...prev.certificates, newCert],
    }));
    setSelectedIndex(nextIdx);
    setConfirmDeleteIdx(null);
  }

  function handleMoveCertificate(fromIdx: number, toIdx: number) {
    doc.setDraft((prev) => ({
      ...prev,
      certificates: moveItem(prev.certificates, fromIdx, toIdx),
    }));
    if (safeSelectedIndex === fromIdx) {
      setSelectedIndex(toIdx);
    } else if (safeSelectedIndex === toIdx) {
      setSelectedIndex(fromIdx);
    }
    setConfirmDeleteIdx(null);
  }

  function handleDeleteCertificate(idx: number) {
    const target = certificates[idx];
    if (target) {
      setNewTempIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
    doc.setDraft((prev) => ({
      ...prev,
      certificates: removeItem(prev.certificates, idx),
    }));
    setConfirmDeleteIdx(null);
    setSelectedIndex((prevIdx) =>
      Math.max(0, Math.min(prevIdx, certificates.length - 2)),
    );
  }

  const prefix =
    safeSelectedIndex >= 0 ? `certificates.${safeSelectedIndex}` : "";

  return (
    <EditorShell
      title="Certificates"
      contentKey="certificates"
      doc={doc}
      discardConfirmOpen={discardConfirmOpen}
      onRequestBack={onRequestBack}
      onRequestClose={onRequestClose}
      onKeepEditing={onKeepEditing}
      onConfirmDiscardAndLeave={onConfirmDiscardAndLeave}
      onSelectIssue={(issuePath) => {
        const match = issuePath.match(/^certificates\.(\d+)(?:\.|$)/);
        if (match?.[1]) {
          const idx = Number(match[1]);
          if (idx >= 0 && idx < certificates.length) {
            setSelectedIndex(idx);
          }
        }
      }}
      closeButtonRef={closeButtonRef}
      titleId={titleId}
    >
      {doc.draft && (
        <div className="grid gap-5 md:grid-cols-[260px_minmax(0,1fr)] md:items-start">
          <div className="space-y-3 rounded-sm border border-border bg-bg/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs uppercase tracking-wider text-muted">
                Certificates ({certificates.length})
              </span>
              <button
                type="button"
                disabled={doc.saving}
                onClick={handleAddCertificate}
                className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold hover:border-gold/60 disabled:opacity-50"
              >
                + Add certificate
              </button>
            </div>

            {certificates.length === 0 ? (
              <p className="rounded-sm border border-dashed border-border p-3 text-xs text-muted">
                No certificates yet. Add one to begin.
              </p>
            ) : (
              <ul className="space-y-2">
                {certificates.map((cert, idx) => {
                  const isActive = idx === safeSelectedIndex;
                  const isConfirmingDelete = confirmDeleteIdx === idx;
                  const certHasError = Object.keys(errors).some((pathKey) =>
                    pathKey.startsWith(`certificates.${idx}.`),
                  );

                  return (
                    <li
                      key={`${cert.id}-${idx}`}
                      className={`space-y-2 rounded-sm border p-2.5 ${
                        isActive
                          ? "border-gold bg-surface"
                          : "border-border bg-bg/50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIndex(idx);
                          setConfirmDeleteIdx(null);
                        }}
                        className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"
                      >
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-medium text-text">
                            {cert.title.trim() || "Untitled certificate"}
                          </span>
                          <span className="block truncate font-mono text-[11px] text-muted">
                            {cert.id}
                          </span>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {cert.status === "unconfirmed" && (
                            <span className="rounded-sm border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                              Hidden
                            </span>
                          )}
                          {certHasError && (
                            <span className="font-mono text-[10px] uppercase text-accent">
                              Error
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1 border-t border-border/60 pt-2">
                        <button
                          type="button"
                          disabled={doc.saving || idx === 0}
                          onClick={() => handleMoveCertificate(idx, idx - 1)}
                          className="cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          disabled={
                            doc.saving || idx === certificates.length - 1
                          }
                          onClick={() => handleMoveCertificate(idx, idx + 1)}
                          className="cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          disabled={doc.saving}
                          onClick={() => setConfirmDeleteIdx(idx)}
                          className="ml-auto cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-accent hover:border-accent/60 disabled:opacity-40"
                        >
                          Delete
                        </button>
                      </div>

                      {isConfirmingDelete && (
                        <div className="space-y-2 rounded-sm border border-accent/50 bg-accent/10 p-2 text-xs">
                          <p className="text-text">
                            Delete &ldquo;
                            {cert.title.trim() || "Untitled certificate"}
                            &rdquo;? History lets you undo after saving.
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteIdx(null)}
                              className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[10px] uppercase text-muted"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCertificate(idx)}
                              className="cursor-pointer rounded-sm border border-accent bg-accent/25 px-2 py-1 font-mono text-[10px] uppercase text-text"
                            >
                              Confirm delete
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selectedCert ? (
            <div className="space-y-4 rounded-sm border border-border bg-bg/50 p-4">
              <div className="rounded-sm border border-border/70 bg-surface/50 px-3 py-2 font-mono text-xs text-muted">
                Certificate ID:{" "}
                <span className="text-text">{selectedCert.id}</span>
                {errors[`${prefix}.id`] && (
                  <p className="mt-1 font-sans text-accent">
                    {errors[`${prefix}.id`]}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Title"
                  fieldPath={`${prefix}.title`}
                  required
                  disabled={doc.saving}
                  value={selectedCert.title}
                  error={errors[`${prefix}.title`]}
                  onChange={(value) => {
                    updateSelectedCertificate((current) => {
                      const updated: Certificate = { ...current, title: value };
                      if (!newTempIds.has(current.id)) {
                        return updated;
                      }
                      const titleSlug = slugify(value);
                      if (!titleSlug) {
                        return updated;
                      }
                      const otherIds = new Set(
                        certificates
                          .filter((c) => c.id !== current.id)
                          .map((c) => c.id),
                      );
                      const nextId = makeUniqueId(titleSlug, otherIds);
                      if (nextId !== current.id) {
                        setNewTempIds((prev) => {
                          const next = new Set(prev);
                          next.delete(current.id);
                          next.add(nextId);
                          return next;
                        });
                      }
                      return { ...updated, id: nextId };
                    });
                  }}
                />

                <TextField
                  label="Issuer"
                  fieldPath={`${prefix}.issuer`}
                  disabled={doc.saving}
                  value={selectedCert.issuer ?? ""}
                  error={errors[`${prefix}.issuer`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      issuer: value,
                    }))
                  }
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Label"
                  fieldPath={`${prefix}.label`}
                  disabled={doc.saving}
                  value={selectedCert.label ?? ""}
                  error={errors[`${prefix}.label`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      label: value,
                    }))
                  }
                />

                <TextField
                  label="Issued date"
                  fieldPath={`${prefix}.issuedDate`}
                  disabled={doc.saving}
                  value={selectedCert.issuedDate ?? ""}
                  error={errors[`${prefix}.issuedDate`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      issuedDate: value,
                    }))
                  }
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Kind"
                  fieldPath={`${prefix}.kind`}
                  emptyOptionLabel="Not specified"
                  options={KIND_OPTIONS}
                  disabled={doc.saving}
                  value={selectedCert.kind ?? ""}
                  error={errors[`${prefix}.kind`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      kind:
                        value === "participation" || value === "course"
                          ? value
                          : undefined,
                    }))
                  }
                />

                <SelectField
                  label="Status"
                  fieldPath={`${prefix}.status`}
                  emptyOptionLabel="Not specified (defaults to confirmed)"
                  options={STATUS_OPTIONS}
                  hint="Unconfirmed certificates are hidden on the public site."
                  disabled={doc.saving}
                  value={selectedCert.status ?? ""}
                  error={errors[`${prefix}.status`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      status:
                        value === "confirmed" || value === "unconfirmed"
                          ? value
                          : undefined,
                    }))
                  }
                />
              </div>

              <TextField
                label="Short card note"
                fieldPath={`${prefix}.shortNote`}
                disabled={doc.saving}
                value={selectedCert.shortNote ?? ""}
                error={errors[`${prefix}.shortNote`]}
                onChange={(value) =>
                  updateSelectedCertificate((current) => ({
                    ...current,
                    shortNote: value,
                  }))
                }
              />

              <TextAreaField
                label="Note"
                fieldPath={`${prefix}.note`}
                rows={2}
                disabled={doc.saving}
                value={selectedCert.note ?? ""}
                error={errors[`${prefix}.note`]}
                onChange={(value) =>
                  updateSelectedCertificate((current) => ({
                    ...current,
                    note: value,
                  }))
                }
              />

              <TextAreaField
                label="Description"
                fieldPath={`${prefix}.description`}
                rows={2}
                disabled={doc.saving}
                value={selectedCert.description ?? ""}
                error={errors[`${prefix}.description`]}
                onChange={(value) =>
                  updateSelectedCertificate((current) => ({
                    ...current,
                    description: value,
                  }))
                }
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Session"
                  fieldPath={`${prefix}.session`}
                  disabled={doc.saving}
                  value={selectedCert.session ?? ""}
                  error={errors[`${prefix}.session`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      session: value,
                    }))
                  }
                />

                <TextField
                  label="Duration"
                  fieldPath={`${prefix}.duration`}
                  disabled={doc.saving}
                  value={selectedCert.duration ?? ""}
                  error={errors[`${prefix}.duration`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      duration: value,
                    }))
                  }
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Grade"
                  fieldPath={`${prefix}.grade`}
                  disabled={doc.saving}
                  value={selectedCert.grade ?? ""}
                  error={errors[`${prefix}.grade`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      grade: value,
                    }))
                  }
                />

                <TextField
                  label="Score"
                  fieldPath={`${prefix}.score`}
                  disabled={doc.saving}
                  value={selectedCert.score ?? ""}
                  error={errors[`${prefix}.score`]}
                  onChange={(value) =>
                    updateSelectedCertificate((current) => ({
                      ...current,
                      score: value,
                    }))
                  }
                />
              </div>

              <TextField
                label="File link"
                fieldPath={`${prefix}.fileUrl`}
                type="url"
                disabled={doc.saving}
                value={selectedCert.fileUrl ?? ""}
                error={errors[`${prefix}.fileUrl`]}
                hint="Use a Google Drive share link set to 'Anyone with the link can view'. A certificate can show your roll number, name or a QR code; only link files you are comfortable making public."
                onChange={(value) =>
                  updateSelectedCertificate((current) => ({
                    ...current,
                    fileUrl: value,
                  }))
                }
              />

              <ObjectListField<CertificateBreakdownItem>
                label="Score breakdown"
                fieldPath={`${prefix}.breakdown`}
                addLabel="Add breakdown row"
                disabled={doc.saving}
                items={selectedCert.breakdown ?? []}
                errorsByPath={errors}
                createEmpty={() => ({ label: "", value: "" })}
                isNonEmpty={(item) =>
                  item.label.trim().length > 0 || item.value.trim().length > 0
                }
                onChange={(nextBreakdown) =>
                  updateSelectedCertificate((current) => ({
                    ...current,
                    breakdown: nextBreakdown,
                  }))
                }
                renderItem={(item, idx, updateItem) => (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextField
                      label="Label"
                      fieldPath={`${prefix}.breakdown.${idx}.label`}
                      required
                      disabled={doc.saving}
                      value={item.label}
                      error={errors[`${prefix}.breakdown.${idx}.label`]}
                      onChange={(value) =>
                        updateItem({ ...item, label: value })
                      }
                    />
                    <TextField
                      label="Value"
                      fieldPath={`${prefix}.breakdown.${idx}.value`}
                      required
                      disabled={doc.saving}
                      value={item.value}
                      error={errors[`${prefix}.breakdown.${idx}.value`]}
                      onChange={(value) =>
                        updateItem({ ...item, value: value })
                      }
                    />
                  </div>
                )}
              />
            </div>
          ) : (
            <div className="rounded-sm border border-dashed border-border p-6 text-center text-sm text-muted">
              Select a certificate on the left or click &ldquo;+ Add
              certificate&rdquo;.
            </div>
          )}
        </div>
      )}
    </EditorShell>
  );
}
