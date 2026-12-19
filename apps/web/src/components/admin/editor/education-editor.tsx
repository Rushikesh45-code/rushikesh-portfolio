"use client";

import type { EducationFile } from "@portfolio/shared";
import { useEffect } from "react";
import { normalizeEducationFileForSave } from "@/lib/form-utils";
import { EditorShell } from "./editor-shell";
import { StringListField, TextAreaField, TextField } from "./fields";
import { useContentDocument } from "./use-content-document";

interface EducationEditorProps {
  discardConfirmOpen: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onRequestBack: () => void;
  onRequestClose: () => void;
  onKeepEditing: () => void;
  onConfirmDiscardAndLeave: () => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
}

export function EducationEditor({
  discardConfirmOpen,
  onDirtyChange,
  onRequestBack,
  onRequestClose,
  onKeepEditing,
  onConfirmDiscardAndLeave,
  closeButtonRef,
  titleId,
}: EducationEditorProps) {
  const doc = useContentDocument<EducationFile>("education", {
    normalize: normalizeEducationFileForSave,
  });

  useEffect(() => {
    onDirtyChange(doc.dirty);
  }, [doc.dirty, onDirtyChange]);

  const draft = doc.draft;
  const errors = doc.issuesByPath;

  return (
    <EditorShell
      title="Journey"
      contentKey="education"
      doc={doc}
      discardConfirmOpen={discardConfirmOpen}
      onRequestBack={onRequestBack}
      onRequestClose={onRequestClose}
      onKeepEditing={onKeepEditing}
      onConfirmDiscardAndLeave={onConfirmDiscardAndLeave}
      closeButtonRef={closeButtonRef}
      titleId={titleId}
    >
      {draft && (
        <div className="space-y-6">
          <section className="space-y-4">
            <h3 className="font-mono text-xs uppercase tracking-widest text-gold">
              Formal education ({draft.education.length})
            </h3>

            {draft.education.length === 0 ? (
              <p className="rounded-sm border border-dashed border-border p-3 text-xs text-muted">
                No formal education entries in this document.
              </p>
            ) : (
              <div className="space-y-4">
                {draft.education.map((entry, idx) => {
                  const prefix = `education.${idx}`;
                  return (
                    <div
                      key={entry.id}
                      className="space-y-4 rounded-sm border border-border bg-bg/50 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2 font-mono text-xs text-muted">
                        <span>
                          Entry ID:{" "}
                          <span className="text-text">{entry.id}</span>
                        </span>
                      </div>

                      <TextField
                        label="Institution"
                        fieldPath={`${prefix}.institution`}
                        required
                        disabled={doc.saving}
                        value={entry.institution}
                        error={errors[`${prefix}.institution`]}
                        onChange={(value) =>
                          doc.setDraft((prev) => {
                            const next = [...prev.education];
                            const current = next[idx];
                            if (!current) return prev;
                            next[idx] = { ...current, institution: value };
                            return { ...prev, education: next };
                          })
                        }
                      />

                      <div className="grid gap-4 sm:grid-cols-2">
                        <TextField
                          label="Degree"
                          fieldPath={`${prefix}.degree`}
                          required
                          disabled={doc.saving}
                          value={entry.degree}
                          error={errors[`${prefix}.degree`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.education];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, degree: value };
                              return { ...prev, education: next };
                            })
                          }
                        />

                        <TextField
                          label="Field of study"
                          fieldPath={`${prefix}.field`}
                          disabled={doc.saving}
                          value={entry.field ?? ""}
                          error={errors[`${prefix}.field`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.education];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, field: value };
                              return { ...prev, education: next };
                            })
                          }
                        />
                      </div>

                      <div className="grid gap-4 sm:grid-cols-3">
                        <TextField
                          label="Expected graduation"
                          fieldPath={`${prefix}.expectedGraduation`}
                          disabled={doc.saving}
                          value={entry.expectedGraduation ?? ""}
                          error={errors[`${prefix}.expectedGraduation`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.education];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = {
                                ...current,
                                expectedGraduation: value,
                              };
                              return { ...prev, education: next };
                            })
                          }
                        />

                        <TextField
                          label="Expected year"
                          fieldPath={`${prefix}.expectedYear`}
                          disabled={doc.saving}
                          value={entry.expectedYear ?? ""}
                          error={errors[`${prefix}.expectedYear`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.education];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, expectedYear: value };
                              return { ...prev, education: next };
                            })
                          }
                        />

                        <TextField
                          label="Current CGPA"
                          fieldPath={`${prefix}.cgpa`}
                          disabled={doc.saving}
                          value={entry.cgpa ?? ""}
                          error={errors[`${prefix}.cgpa`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.education];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, cgpa: value };
                              return { ...prev, education: next };
                            })
                          }
                        />
                      </div>

                      <TextAreaField
                        label="Notes"
                        fieldPath={`${prefix}.notes`}
                        rows={2}
                        disabled={doc.saving}
                        value={entry.notes ?? ""}
                        error={errors[`${prefix}.notes`]}
                        onChange={(value) =>
                          doc.setDraft((prev) => {
                            const next = [...prev.education];
                            const current = next[idx];
                            if (!current) return prev;
                            next[idx] = { ...current, notes: value };
                            return { ...prev, education: next };
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-4 border-t border-border pt-5">
            <div className="space-y-1">
              <h3 className="font-mono text-xs uppercase tracking-widest text-gold">
                Mountain checkpoints ({draft.climb.length})
              </h3>
              <p className="text-xs text-muted">
                The mountain layout has a fixed set of checkpoints, so you can
                edit their text but not add or remove them.
              </p>
            </div>

            {draft.climb.length === 0 ? (
              <p className="rounded-sm border border-dashed border-border p-3 text-xs text-muted">
                No climb checkpoints in this document.
              </p>
            ) : (
              <div className="space-y-4">
                {draft.climb.map((checkpoint, idx) => {
                  const prefix = `climb.${idx}`;
                  return (
                    <div
                      key={checkpoint.id}
                      className="space-y-4 rounded-sm border border-border bg-bg/50 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2 font-mono text-xs text-muted">
                        <span>
                          Checkpoint {idx + 1} · ID:{" "}
                          <span className="text-text">{checkpoint.id}</span>
                        </span>
                        <span className="rounded-sm border border-border bg-surface px-2 py-0.5 text-[10px] uppercase tracking-wider text-gold">
                          Level: {checkpoint.level}
                        </span>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <TextField
                          label="Label"
                          fieldPath={`${prefix}.label`}
                          required
                          disabled={doc.saving}
                          value={checkpoint.label}
                          error={errors[`${prefix}.label`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.climb];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, label: value };
                              return { ...prev, climb: next };
                            })
                          }
                        />

                        <TextField
                          label="Eyebrow"
                          fieldPath={`${prefix}.eyebrow`}
                          required
                          disabled={doc.saving}
                          value={checkpoint.eyebrow}
                          error={errors[`${prefix}.eyebrow`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.climb];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, eyebrow: value };
                              return { ...prev, climb: next };
                            })
                          }
                        />
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <TextField
                          label="Title"
                          fieldPath={`${prefix}.title`}
                          required
                          disabled={doc.saving}
                          value={checkpoint.title}
                          error={errors[`${prefix}.title`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.climb];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, title: value };
                              return { ...prev, climb: next };
                            })
                          }
                        />

                        <TextField
                          label="Subtitle"
                          fieldPath={`${prefix}.subtitle`}
                          disabled={doc.saving}
                          value={checkpoint.subtitle ?? ""}
                          error={errors[`${prefix}.subtitle`]}
                          onChange={(value) =>
                            doc.setDraft((prev) => {
                              const next = [...prev.climb];
                              const current = next[idx];
                              if (!current) return prev;
                              next[idx] = { ...current, subtitle: value };
                              return { ...prev, climb: next };
                            })
                          }
                        />
                      </div>

                      <TextAreaField
                        label="Body"
                        fieldPath={`${prefix}.body`}
                        required
                        rows={4}
                        showCount
                        disabled={doc.saving}
                        value={checkpoint.body}
                        error={errors[`${prefix}.body`]}
                        onChange={(value) =>
                          doc.setDraft((prev) => {
                            const next = [...prev.climb];
                            const current = next[idx];
                            if (!current) return prev;
                            next[idx] = { ...current, body: value };
                            return { ...prev, climb: next };
                          })
                        }
                      />

                      <StringListField
                        label="Tags"
                        fieldPath={`${prefix}.tags`}
                        addLabel="Add tag"
                        disabled={doc.saving}
                        items={checkpoint.tags ?? []}
                        errorsByPath={errors}
                        onChange={(nextTags) =>
                          doc.setDraft((prev) => {
                            const next = [...prev.climb];
                            const current = next[idx];
                            if (!current) return prev;
                            next[idx] = { ...current, tags: nextTags };
                            return { ...prev, climb: next };
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </EditorShell>
  );
}
