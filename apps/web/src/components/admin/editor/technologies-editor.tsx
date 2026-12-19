"use client";

import {
  ProjectsFileSchema,
  type Project,
  type TechnologiesFile,
  type Technology,
  type TechnologyCategory,
} from "@portfolio/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getContentDocument } from "@/lib/api-client";
import {
  findProjectsUsingTechnology,
  moveItem,
  normalizeTechnologiesFileForSave,
  removeItem,
  slugify,
} from "@/lib/form-utils";
import { EditorShell } from "./editor-shell";
import {
  SelectField,
  StringListField,
  TextAreaField,
  TextField,
} from "./fields";
import { useContentDocument } from "./use-content-document";

interface TechnologiesEditorProps {
  discardConfirmOpen: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onRequestBack: () => void;
  onRequestClose: () => void;
  onKeepEditing: () => void;
  onConfirmDiscardAndLeave: () => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
}

const CATEGORY_OPTIONS: ReadonlyArray<{
  value: TechnologyCategory;
  label: string;
}> = [
  { value: "languages", label: "Languages" },
  { value: "backend", label: "Backend" },
  { value: "databases", label: "Databases" },
  { value: "tools", label: "Tools" },
  { value: "foundations", label: "Foundations" },
];

const GROUP_OPTIONS = [
  { value: "core", label: "Core" },
  { value: "project", label: "Project" },
] as const;

function makeUniqueId(base: string, existingIds: ReadonlySet<string>): string {
  const cleanBase = slugify(base) || "skill";
  if (!existingIds.has(cleanBase)) {
    return cleanBase;
  }
  let counter = 2;
  while (existingIds.has(`${cleanBase}-${counter}`)) {
    counter += 1;
  }
  return `${cleanBase}-${counter}`;
}

export function TechnologiesEditor({
  discardConfirmOpen,
  onDirtyChange,
  onRequestBack,
  onRequestClose,
  onKeepEditing,
  onConfirmDiscardAndLeave,
  closeButtonRef,
  titleId,
}: TechnologiesEditorProps) {
  const doc = useContentDocument<TechnologiesFile>("technologies", {
    normalize: normalizeTechnologiesFileForSave,
  });

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);
  const [projectsStatus, setProjectsStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [projectsList, setProjectsList] = useState<Project[]>([]);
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

  const loadProjectsForReferenceCheck = useCallback(async () => {
    setProjectsStatus("loading");
    const res = await getContentDocument("projects");
    if (!res.ok) {
      setProjectsStatus("error");
      return;
    }
    const parsed = ProjectsFileSchema.safeParse(res.data.data);
    if (!parsed.success) {
      setProjectsStatus("error");
      return;
    }
    setProjectsList(parsed.data.projects);
    setProjectsStatus("ready");
  }, []);

  useEffect(() => {
    void loadProjectsForReferenceCheck();
  }, [loadProjectsForReferenceCheck]);

  const technologies = useMemo(
    () => doc.draft?.technologies ?? [],
    [doc.draft],
  );
  const safeSelectedIndex =
    technologies.length === 0
      ? -1
      : Math.min(Math.max(0, selectedIndex), technologies.length - 1);
  const selectedTech =
    safeSelectedIndex >= 0 ? technologies[safeSelectedIndex] : undefined;

  const groupedByCategory = useMemo(() => {
    return CATEGORY_OPTIONS.map((cat) => ({
      category: cat.value,
      label: cat.label,
      entries: technologies
        .map((tech, idx) => ({ tech, idx }))
        .filter(({ tech }) => tech.category === cat.value),
    }));
  }, [technologies]);

  const errors = doc.issuesByPath;

  function updateSelectedTechnology(
    updater: (current: Technology) => Technology,
  ) {
    if (safeSelectedIndex < 0) return;
    doc.setDraft((prev) => {
      const current = prev.technologies[safeSelectedIndex];
      if (!current) return prev;
      const next = [...prev.technologies];
      next[safeSelectedIndex] = updater(current);
      return { ...prev, technologies: next };
    });
  }

  function handleAddTechnology() {
    counterRef.current += 1;
    const existingIds = new Set(technologies.map((t) => t.id));
    const tempId = makeUniqueId(`skill-${counterRef.current}`, existingIds);

    const defaultCategory: TechnologyCategory =
      selectedTech?.category ?? "languages";

    const newTech: Technology = {
      id: tempId,
      name: "",
      category: defaultCategory,
      group: "core",
    };

    const nextIdx = technologies.length;
    setNewTempIds((prev) => new Set(prev).add(tempId));
    doc.setDraft((prev) => ({
      ...prev,
      technologies: [...prev.technologies, newTech],
    }));
    setSelectedIndex(nextIdx);
    setConfirmDeleteIdx(null);
  }

  function handleMoveTechnology(fromIdx: number, toIdx: number) {
    doc.setDraft((prev) => ({
      ...prev,
      technologies: moveItem(prev.technologies, fromIdx, toIdx),
    }));
    if (safeSelectedIndex === fromIdx) {
      setSelectedIndex(toIdx);
    } else if (fromIdx < toIdx) {
      if (safeSelectedIndex > fromIdx && safeSelectedIndex <= toIdx) {
        setSelectedIndex(safeSelectedIndex - 1);
      }
    } else if (toIdx < fromIdx) {
      if (safeSelectedIndex >= toIdx && safeSelectedIndex < fromIdx) {
        setSelectedIndex(safeSelectedIndex + 1);
      }
    }
    setConfirmDeleteIdx(null);
  }

  function handleDeleteTechnology(idx: number) {
    const target = technologies[idx];
    if (target) {
      if (projectsStatus !== "ready") {
        return;
      }
      if (findProjectsUsingTechnology(projectsList, target.id).length > 0) {
        return;
      }
      setNewTempIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
    doc.setDraft((prev) => ({
      ...prev,
      technologies: removeItem(prev.technologies, idx),
    }));
    setConfirmDeleteIdx(null);
    setSelectedIndex((prevIdx) =>
      Math.max(0, Math.min(prevIdx, technologies.length - 2)),
    );
  }

  const prefix =
    safeSelectedIndex >= 0 ? `technologies.${safeSelectedIndex}` : "";

  return (
    <EditorShell
      title="Skills"
      contentKey="technologies"
      doc={doc}
      discardConfirmOpen={discardConfirmOpen}
      onRequestBack={onRequestBack}
      onRequestClose={onRequestClose}
      onKeepEditing={onKeepEditing}
      onConfirmDiscardAndLeave={onConfirmDiscardAndLeave}
      onSelectIssue={(issuePath) => {
        const match = issuePath.match(/^technologies\.(\d+)(?:\.|$)/);
        if (match?.[1]) {
          const idx = Number(match[1]);
          if (idx >= 0 && idx < technologies.length) {
            setSelectedIndex(idx);
          }
        }
      }}
      closeButtonRef={closeButtonRef}
      titleId={titleId}
    >
      {doc.draft && (
        <div className="space-y-4">
          {projectsStatus === "error" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-gold/50 bg-gold/10 px-3.5 py-2.5 text-xs text-gold">
              <span>
                Could not load projects to check which skills are referenced.
                Deleting skills is disabled until projects load.
              </span>
              <button
                type="button"
                onClick={() => void loadProjectsForReferenceCheck()}
                className="cursor-pointer rounded-sm border border-gold/50 bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold"
              >
                Retry
              </button>
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-[280px_minmax(0,1fr)] md:items-start">
            <div className="space-y-3 rounded-sm border border-border bg-bg/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs uppercase tracking-wider text-muted">
                  Skills ({technologies.length})
                </span>
                <button
                  type="button"
                  disabled={doc.saving}
                  onClick={handleAddTechnology}
                  className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold hover:border-gold/60 disabled:opacity-50"
                >
                  + Add skill
                </button>
              </div>

              {technologies.length === 0 ? (
                <p className="rounded-sm border border-dashed border-border p-3 text-xs text-muted">
                  No skills yet. Add one to begin.
                </p>
              ) : (
                <div className="space-y-3">
                  {groupedByCategory.map((group) => (
                    <div key={group.category} className="space-y-1.5">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-gold">
                        {group.label} ({group.entries.length})
                      </h3>

                      {group.entries.length === 0 ? (
                        <p className="rounded-sm border border-dashed border-border/70 px-2.5 py-1.5 text-[11px] text-muted">
                          None in {group.label}.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {group.entries.map(({ tech, idx }, groupPos) => {
                            const isActive = idx === safeSelectedIndex;
                            const isConfirmingDelete = confirmDeleteIdx === idx;
                            const prevEntry = group.entries[groupPos - 1];
                            const nextEntry = group.entries[groupPos + 1];
                            const techHasError = Object.keys(errors).some(
                              (pathKey) =>
                                pathKey.startsWith(`technologies.${idx}.`),
                            );
                            const usedByProjects =
                              projectsStatus === "ready"
                                ? findProjectsUsingTechnology(
                                    projectsList,
                                    tech.id,
                                  )
                                : [];
                            const deleteDisabled =
                              doc.saving ||
                              projectsStatus !== "ready" ||
                              usedByProjects.length > 0;

                            return (
                              <li
                                key={`${tech.id}-${idx}`}
                                className={`space-y-1.5 rounded-sm border p-2 ${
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
                                      {tech.name.trim() || "Untitled skill"}
                                    </span>
                                    <span className="block truncate font-mono text-[11px] text-muted">
                                      {tech.id}
                                    </span>
                                  </div>
                                  {techHasError && (
                                    <span className="shrink-0 font-mono text-[10px] uppercase text-accent">
                                      Error
                                    </span>
                                  )}
                                </button>

                                {usedByProjects.length > 0 && (
                                  <p className="text-[11px] leading-snug text-muted">
                                    Used by:{" "}
                                    {usedByProjects
                                      .map((p) => p.title.trim() || p.id)
                                      .join(", ")}
                                    . Remove it from those projects first.
                                  </p>
                                )}

                                <div className="flex items-center gap-1 border-t border-border/60 pt-1.5">
                                  <button
                                    type="button"
                                    disabled={doc.saving || !prevEntry}
                                    onClick={() => {
                                      if (prevEntry) {
                                        handleMoveTechnology(
                                          idx,
                                          prevEntry.idx,
                                        );
                                      }
                                    }}
                                    className="cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Up
                                  </button>
                                  <button
                                    type="button"
                                    disabled={doc.saving || !nextEntry}
                                    onClick={() => {
                                      if (nextEntry) {
                                        handleMoveTechnology(
                                          idx,
                                          nextEntry.idx,
                                        );
                                      }
                                    }}
                                    className="cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Down
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deleteDisabled}
                                    onClick={() => setConfirmDeleteIdx(idx)}
                                    className="ml-auto cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-accent hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Delete
                                  </button>
                                </div>

                                {isConfirmingDelete && !deleteDisabled && (
                                  <div className="space-y-2 rounded-sm border border-accent/50 bg-accent/10 p-2 text-xs">
                                    <p className="text-text">
                                      Delete &ldquo;
                                      {tech.name.trim() || "Untitled skill"}
                                      &rdquo;? History lets you undo after
                                      saving.
                                    </p>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteIdx(null)
                                        }
                                        className="cursor-pointer rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[10px] uppercase text-muted"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleDeleteTechnology(idx)
                                        }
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
                  ))}
                </div>
              )}
            </div>

            {selectedTech ? (
              <div className="space-y-4 rounded-sm border border-border bg-bg/50 p-4">
                <div className="rounded-sm border border-border/70 bg-surface/50 px-3 py-2 font-mono text-xs text-muted">
                  Skill ID:{" "}
                  <span className="text-text">{selectedTech.id}</span>
                  {errors[`${prefix}.id`] && (
                    <p className="mt-1 font-sans text-accent">
                      {errors[`${prefix}.id`]}
                    </p>
                  )}
                </div>

                {projectsStatus === "ready" &&
                  (() => {
                    const usedBy = findProjectsUsingTechnology(
                      projectsList,
                      selectedTech.id,
                    );
                    if (usedBy.length === 0) return null;
                    return (
                      <p className="rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gold">
                        Used by:{" "}
                        {usedBy
                          .map((p) => p.title.trim() || p.id)
                          .join(", ")}
                        . Remove it from those projects first.
                      </p>
                    );
                  })()}

                <TextField
                  label="Name"
                  fieldPath={`${prefix}.name`}
                  required
                  disabled={doc.saving}
                  value={selectedTech.name}
                  error={errors[`${prefix}.name`]}
                  onChange={(value) => {
                    updateSelectedTechnology((current) => {
                      const updated: Technology = { ...current, name: value };
                      if (!newTempIds.has(current.id)) {
                        return updated;
                      }
                      const nameSlug = slugify(value);
                      if (!nameSlug) {
                        return updated;
                      }
                      const otherIds = new Set(
                        technologies
                          .filter((t) => t.id !== current.id)
                          .map((t) => t.id),
                      );
                      const nextId = makeUniqueId(nameSlug, otherIds);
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

                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField
                    label="Category"
                    fieldPath={`${prefix}.category`}
                    required
                    options={CATEGORY_OPTIONS}
                    disabled={doc.saving}
                    value={selectedTech.category}
                    error={errors[`${prefix}.category`]}
                    onChange={(value) => {
                      const valid = CATEGORY_OPTIONS.some(
                        (opt) => opt.value === value,
                      );
                      if (!valid) return;
                      updateSelectedTechnology((current) => ({
                        ...current,
                        category: value as TechnologyCategory,
                      }));
                    }}
                  />

                  <SelectField
                    label="Group"
                    fieldPath={`${prefix}.group`}
                    emptyOptionLabel="Not specified"
                    options={GROUP_OPTIONS}
                    disabled={doc.saving}
                    value={selectedTech.group ?? ""}
                    error={errors[`${prefix}.group`]}
                    onChange={(value) =>
                      updateSelectedTechnology((current) => ({
                        ...current,
                        group:
                          value === "core" || value === "project"
                            ? value
                            : undefined,
                      }))
                    }
                  />
                </div>

                <StringListField
                  label="Used in projects"
                  fieldPath={`${prefix}.usedIn`}
                  addLabel="Add project ID"
                  hint="Project IDs where this skill is highlighted (optional)."
                  disabled={doc.saving}
                  items={selectedTech.usedIn ?? []}
                  errorsByPath={errors}
                  onChange={(nextUsedIn) =>
                    updateSelectedTechnology((current) => ({
                      ...current,
                      usedIn: nextUsedIn,
                    }))
                  }
                />

                <TextAreaField
                  label="Note"
                  fieldPath={`${prefix}.note`}
                  rows={2}
                  disabled={doc.saving}
                  value={selectedTech.note ?? ""}
                  error={errors[`${prefix}.note`]}
                  onChange={(value) =>
                    updateSelectedTechnology((current) => ({
                      ...current,
                      note: value,
                    }))
                  }
                />
              </div>
            ) : (
              <div className="rounded-sm border border-dashed border-border p-6 text-center text-sm text-muted">
                Select a skill on the left or click &ldquo;+ Add skill&rdquo;.
              </div>
            )}
          </div>
        </div>
      )}
    </EditorShell>
  );
}
