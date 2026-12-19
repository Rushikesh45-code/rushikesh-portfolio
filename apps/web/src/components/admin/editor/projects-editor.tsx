"use client";

import {
  TechnologiesFileSchema,
  type Project,
  type ProjectLink,
  type ProjectMedia,
  type ProjectsFile,
  type Technology,
} from "@portfolio/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { getContentDocument } from "@/lib/api-client";
import {
  moveItem,
  normalizeProjectsFileForSave,
  removeItem,
  slugify,
} from "@/lib/form-utils";
import { EditorShell } from "./editor-shell";
import {
  ObjectListField,
  SelectField,
  StringListField,
  TextAreaField,
  TextField,
  ToggleField,
} from "./fields";
import { useContentDocument } from "./use-content-document";

interface ProjectsEditorProps {
  discardConfirmOpen: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onRequestBack: () => void;
  onRequestClose: () => void;
  onKeepEditing: () => void;
  onConfirmDiscardAndLeave: () => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
}

const OWNERSHIP_OPTIONS = [
  { value: "solo", label: "Solo" },
  { value: "team", label: "Team" },
] as const;

const LINK_KIND_OPTIONS = [
  { value: "repo", label: "Repository" },
  { value: "video", label: "Video" },
  { value: "live", label: "Live" },
  { value: "docs", label: "Docs" },
] as const;

const MEDIA_TYPE_OPTIONS = [
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
  { value: "placeholder", label: "Placeholder" },
] as const;

const VIDEO_PROVIDER_OPTIONS = [
  { value: "youtube", label: "YouTube" },
  { value: "drive", label: "Google Drive" },
] as const;

function makeUniqueId(base: string, existingIds: ReadonlySet<string>): string {
  const cleanBase = slugify(base) || "project";
  if (!existingIds.has(cleanBase)) {
    return cleanBase;
  }
  let counter = 2;
  while (existingIds.has(`${cleanBase}-${counter}`)) {
    counter += 1;
  }
  return `${cleanBase}-${counter}`;
}

export function ProjectsEditor({
  discardConfirmOpen,
  onDirtyChange,
  onRequestBack,
  onRequestClose,
  onKeepEditing,
  onConfirmDiscardAndLeave,
  closeButtonRef,
  titleId,
}: ProjectsEditorProps) {
  const doc = useContentDocument<ProjectsFile>("projects", {
    normalize: normalizeProjectsFileForSave,
  });

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);
  const [techOptions, setTechOptions] = useState<Technology[]>([]);
  const [techLoadError, setTechLoadError] = useState(false);

  // Track newly added projects (until saved) so slug auto-suggests and id generates once from slug.
  const [newProjectTempIds, setNewProjectTempIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [manualSlugIds, setManualSlugIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [idFinalizedIds, setIdFinalizedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const newProjectCounterRef = useRef(0);

  useEffect(() => {
    onDirtyChange(doc.dirty);
  }, [doc.dirty, onDirtyChange]);

  // Clear local new-project tracking whenever document reloads or saves cleanly.
  useEffect(() => {
    if (!doc.dirty) {
      setNewProjectTempIds(new Set());
      setManualSlugIds(new Set());
      setIdFinalizedIds(new Set());
    }
  }, [doc.dirty, doc.version]);

  // Load technologies read-only for the technologyIds multi-select checklist.
  useEffect(() => {
    let active = true;
    async function loadTechs() {
      const res = await getContentDocument("technologies");
      if (!active) return;
      if (!res.ok) {
        setTechLoadError(true);
        return;
      }
      const parsed = TechnologiesFileSchema.safeParse(res.data.data);
      if (!parsed.success) {
        setTechLoadError(true);
        return;
      }
      setTechOptions(parsed.data.technologies);
      setTechLoadError(false);
    }
    void loadTechs();
    return () => {
      active = false;
    };
  }, []);

  const projects = useMemo(() => doc.draft?.projects ?? [], [doc.draft]);
  const safeSelectedIndex =
    projects.length === 0
      ? -1
      : Math.min(Math.max(0, selectedIndex), projects.length - 1);
  const selectedProject =
    safeSelectedIndex >= 0 ? projects[safeSelectedIndex] : undefined;

  const originalById = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of doc.original?.projects ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [doc.original]);

  const errors = doc.issuesByPath;

  function updateSelectedProject(updater: (current: Project) => Project) {
    if (safeSelectedIndex < 0) return;
    doc.setDraft((prev) => {
      const current = prev.projects[safeSelectedIndex];
      if (!current) return prev;
      const nextProjects = [...prev.projects];
      nextProjects[safeSelectedIndex] = updater(current);
      return { ...prev, projects: nextProjects };
    });
  }

  function handleAddProject() {
    newProjectCounterRef.current += 1;
    const existingIds = new Set(projects.map((p) => p.id));
    const tempId = makeUniqueId(
      `new-project-${newProjectCounterRef.current}`,
      existingIds,
    );

    const newProject: Project = {
      id: tempId,
      slug: "",
      title: "",
      summary: "",
      tags: [],
      featured: false,
    };

    const nextIdx = projects.length;
    setNewProjectTempIds((prev) => new Set(prev).add(tempId));
    doc.setDraft((prev) => ({
      ...prev,
      projects: [...prev.projects, newProject],
    }));
    setSelectedIndex(nextIdx);
    setConfirmDeleteIdx(null);
  }

  function handleMoveProject(fromIdx: number, toIdx: number) {
    doc.setDraft((prev) => ({
      ...prev,
      projects: moveItem(prev.projects, fromIdx, toIdx),
    }));
    if (safeSelectedIndex === fromIdx) {
      setSelectedIndex(toIdx);
    } else if (safeSelectedIndex === toIdx) {
      setSelectedIndex(fromIdx);
    }
    setConfirmDeleteIdx(null);
  }

  function handleDeleteProject(idx: number) {
    const target = projects[idx];
    if (target) {
      setNewProjectTempIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
    doc.setDraft((prev) => ({
      ...prev,
      projects: removeItem(prev.projects, idx),
    }));
    setConfirmDeleteIdx(null);
    setSelectedIndex((prevIdx) => Math.max(0, Math.min(prevIdx, projects.length - 2)));
  }

  const isSelectedNew = selectedProject
    ? newProjectTempIds.has(selectedProject.id)
    : false;
  const originalProject = selectedProject
    ? originalById.get(selectedProject.id)
    : undefined;
  const slugChangedWarning = Boolean(
    selectedProject &&
      !isSelectedNew &&
      originalProject &&
      selectedProject.slug !== originalProject.slug,
  );

  const prefix = safeSelectedIndex >= 0 ? `projects.${safeSelectedIndex}` : "";

  function applySlugAndMaybeGenerateId(nextSlug: string, current: Project): Project {
    if (
      !newProjectTempIds.has(current.id) ||
      idFinalizedIds.has(current.id)
    ) {
      return { ...current, slug: nextSlug };
    }

    const cleanSlug = slugify(nextSlug);
    if (!cleanSlug) {
      return { ...current, slug: nextSlug };
    }

    const otherIds = new Set(
      projects.filter((p) => p.id !== current.id).map((p) => p.id),
    );
    const finalId = makeUniqueId(cleanSlug, otherIds);
    setNewProjectTempIds((prev) => {
      const next = new Set(prev);
      next.delete(current.id);
      next.add(finalId);
      return next;
    });
    if (manualSlugIds.has(current.id)) {
      setManualSlugIds((prev) => {
        const next = new Set(prev);
        next.delete(current.id);
        next.add(finalId);
        return next;
      });
    }
    setIdFinalizedIds((prev) => new Set(prev).add(finalId));

    return {
      ...current,
      id: finalId,
      slug: nextSlug,
    };
  }

  return (
    <EditorShell
      title="Projects"
      contentKey="projects"
      doc={doc}
      discardConfirmOpen={discardConfirmOpen}
      onRequestBack={onRequestBack}
      onRequestClose={onRequestClose}
      onKeepEditing={onKeepEditing}
      onConfirmDiscardAndLeave={onConfirmDiscardAndLeave}
      onSelectIssue={(issuePath) => {
        const match = issuePath.match(/^projects\.(\d+)(?:\.|$)/);
        if (match?.[1]) {
          const idx = Number(match[1]);
          if (idx >= 0 && idx < projects.length) {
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
                Projects ({projects.length})
              </span>
              <button
                type="button"
                disabled={doc.saving}
                onClick={handleAddProject}
                className="cursor-pointer rounded-sm border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-gold hover:border-gold/60 disabled:opacity-50"
              >
                + Add project
              </button>
            </div>

            {projects.length === 0 ? (
              <p className="rounded-sm border border-dashed border-border p-3 text-xs text-muted">
                No projects yet. Add one to begin.
              </p>
            ) : (
              <ul className="space-y-2">
                {projects.map((project, idx) => {
                  const isActive = idx === safeSelectedIndex;
                  const isConfirmingDelete = confirmDeleteIdx === idx;
                  const projectHasError = Object.keys(errors).some((pathKey) =>
                    pathKey.startsWith(`projects.${idx}.`),
                  );

                  return (
                    <li
                      key={`${project.id}-${idx}`}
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
                            {project.title.trim() || "Untitled project"}
                          </span>
                          <span className="block truncate font-mono text-[11px] text-muted">
                            {project.slug.trim() || project.id}
                          </span>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {project.featured && (
                            <span className="rounded-sm border border-gold/50 bg-gold/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-gold">
                              Featured
                            </span>
                          )}
                          {projectHasError && (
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
                          onClick={() => handleMoveProject(idx, idx - 1)}
                          className="cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase text-muted hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          disabled={doc.saving || idx === projects.length - 1}
                          onClick={() => handleMoveProject(idx, idx + 1)}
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
                            {project.title.trim() || "Untitled project"}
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
                              onClick={() => handleDeleteProject(idx)}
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

          {selectedProject ? (
            <div className="space-y-4">
              <details
                open
                className="rounded-sm border border-border bg-bg/50 p-4"
              >
                <summary className="cursor-pointer font-mono text-xs uppercase tracking-widest text-gold">
                  Basics
                </summary>
                <div className="mt-4 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      label="Title"
                      fieldPath={`${prefix}.title`}
                      required
                      disabled={doc.saving}
                      value={selectedProject.title}
                      error={errors[`${prefix}.title`]}
                      onChange={(value) => {
                        updateSelectedProject((current) => {
                          const updated: Project = { ...current, title: value };
                          if (
                            newProjectTempIds.has(current.id) &&
                            !manualSlugIds.has(current.id)
                          ) {
                            return applySlugAndMaybeGenerateId(
                              slugify(value),
                              updated,
                            );
                          }
                          return updated;
                        });
                      }}
                    />

                    <TextField
                      label="Slug"
                      fieldPath={`${prefix}.slug`}
                      required
                      disabled={doc.saving}
                      value={selectedProject.slug}
                      error={errors[`${prefix}.slug`]}
                      hint={
                        slugChangedWarning
                          ? "Changing the slug on an existing project may change its page URL or anchors."
                          : undefined
                      }
                      onChange={(value) => {
                        updateSelectedProject((current) => {
                          if (newProjectTempIds.has(current.id)) {
                            setManualSlugIds((prev) =>
                              new Set(prev).add(current.id),
                            );
                          }
                          return applySlugAndMaybeGenerateId(value, current);
                        });
                      }}
                    />
                  </div>

                  <div className="rounded-sm border border-border/70 bg-surface/50 px-3 py-2 font-mono text-xs text-muted">
                    Project ID:{" "}
                    <span className="text-text">{selectedProject.id}</span>
                    {errors[`${prefix}.id`] && (
                      <p className="mt-1 font-sans text-accent">
                        {errors[`${prefix}.id`]}
                      </p>
                    )}
                  </div>

                  <TextAreaField
                    label="Summary"
                    fieldPath={`${prefix}.summary`}
                    required
                    rows={3}
                    showCount
                    disabled={doc.saving}
                    value={selectedProject.summary}
                    error={errors[`${prefix}.summary`]}
                    onChange={(value) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        summary: value,
                      }))
                    }
                  />

                  <div className="grid gap-4 sm:grid-cols-3">
                    <TextField
                      label="Role"
                      fieldPath={`${prefix}.role`}
                      disabled={doc.saving}
                      value={selectedProject.role ?? ""}
                      error={errors[`${prefix}.role`]}
                      onChange={(value) =>
                        updateSelectedProject((current) => ({
                          ...current,
                          role: value,
                        }))
                      }
                    />

                    <TextField
                      label="Period"
                      fieldPath={`${prefix}.period`}
                      disabled={doc.saving}
                      value={selectedProject.period ?? ""}
                      error={errors[`${prefix}.period`]}
                      onChange={(value) =>
                        updateSelectedProject((current) => ({
                          ...current,
                          period: value,
                        }))
                      }
                    />

                    <SelectField
                      label="Ownership"
                      fieldPath={`${prefix}.ownership`}
                      emptyOptionLabel="Not specified"
                      options={OWNERSHIP_OPTIONS}
                      disabled={doc.saving}
                      value={selectedProject.ownership ?? ""}
                      error={errors[`${prefix}.ownership`]}
                      onChange={(value) =>
                        updateSelectedProject((current) => ({
                          ...current,
                          ownership:
                            value === "solo" || value === "team"
                              ? value
                              : undefined,
                        }))
                      }
                    />
                  </div>

                  <ToggleField
                    label="Featured project"
                    fieldPath={`${prefix}.featured`}
                    description="Exactly one project should be marked as featured."
                    disabled={doc.saving}
                    checked={selectedProject.featured}
                    error={errors[`${prefix}.featured`]}
                    onChange={(checked) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        featured: checked,
                      }))
                    }
                  />
                </div>
              </details>

              <details className="rounded-sm border border-border bg-bg/50 p-4">
                <summary className="cursor-pointer font-mono text-xs uppercase tracking-widest text-gold">
                  Details
                </summary>
                <div className="mt-4 space-y-5">
                  <StringListField
                    label="Tags"
                    fieldPath={`${prefix}.tags`}
                    addLabel="Add tag"
                    disabled={doc.saving}
                    items={selectedProject.tags}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        tags: next,
                      }))
                    }
                  />

                  <fieldset className="space-y-2">
                    <legend className="font-mono text-xs uppercase tracking-wider text-muted">
                      Technologies (optional)
                    </legend>
                    {techLoadError ? (
                      <p className="rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gold">
                        Could not load the skills list. Existing technology IDs
                        remain unchanged.
                      </p>
                    ) : techOptions.length === 0 ? (
                      <p className="text-xs text-muted">
                        Loading skills list...
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {techOptions.map((tech) => {
                          const activeIds =
                            selectedProject.technologyIds ?? [];
                          const checked = activeIds.includes(tech.id);
                          return (
                            <label
                              key={tech.id}
                              className={`flex cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-1 font-mono text-xs ${
                                checked
                                  ? "border-gold/60 bg-gold/10 text-gold"
                                  : "border-border bg-bg text-muted hover:text-text"
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={doc.saving}
                                checked={checked}
                                onChange={(event) => {
                                  updateSelectedProject((current) => {
                                    const currentIds =
                                      current.technologyIds ?? [];
                                    const nextIds = event.target.checked
                                      ? [...currentIds, tech.id]
                                      : currentIds.filter(
                                          (id) => id !== tech.id,
                                        );
                                    return {
                                      ...current,
                                      technologyIds: nextIds,
                                    };
                                  });
                                }}
                                className="accent-gold"
                              />
                              <span>{tech.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>

                  <StringListField
                    label="Description paragraphs"
                    fieldPath={`${prefix}.description`}
                    multiline
                    addLabel="Add paragraph"
                    disabled={doc.saving}
                    items={selectedProject.description ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        description: next,
                      }))
                    }
                  />

                  <StringListField
                    label="Problem paragraphs"
                    fieldPath={`${prefix}.problem`}
                    multiline
                    addLabel="Add paragraph"
                    disabled={doc.saving}
                    items={selectedProject.problem ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        problem: next,
                      }))
                    }
                  />

                  <StringListField
                    label="Architecture paragraphs"
                    fieldPath={`${prefix}.architecture`}
                    multiline
                    addLabel="Add paragraph"
                    disabled={doc.saving}
                    items={selectedProject.architecture ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        architecture: next,
                      }))
                    }
                  />

                  <div className="space-y-3 rounded-sm border border-border/80 bg-surface/40 p-3">
                    <span className="block font-mono text-xs uppercase tracking-wider text-muted">
                      My contribution (optional, for team projects)
                    </span>
                    <TextAreaField
                      label="Contribution summary"
                      fieldPath={`${prefix}.contribution.summary`}
                      rows={2}
                      disabled={doc.saving}
                      value={selectedProject.contribution?.summary ?? ""}
                      error={errors[`${prefix}.contribution.summary`]}
                      onChange={(value) =>
                        updateSelectedProject((current) => ({
                          ...current,
                          contribution: {
                            summary: value,
                            modules: current.contribution?.modules,
                          },
                        }))
                      }
                    />
                    <StringListField
                      label="Contribution modules"
                      fieldPath={`${prefix}.contribution.modules`}
                      addLabel="Add module"
                      disabled={doc.saving}
                      items={selectedProject.contribution?.modules ?? []}
                      errorsByPath={errors}
                      onChange={(next) =>
                        updateSelectedProject((current) => ({
                          ...current,
                          contribution: {
                            summary: current.contribution?.summary ?? "",
                            modules: next,
                          },
                        }))
                      }
                    />
                  </div>

                  <StringListField
                    label="Features"
                    fieldPath={`${prefix}.features`}
                    addLabel="Add feature"
                    disabled={doc.saving}
                    items={selectedProject.features ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        features: next,
                      }))
                    }
                  />

                  <StringListField
                    label="Technical highlights"
                    fieldPath={`${prefix}.highlights`}
                    addLabel="Add highlight"
                    disabled={doc.saving}
                    items={selectedProject.highlights ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        highlights: next,
                      }))
                    }
                  />

                  <StringListField
                    label="Known limits"
                    fieldPath={`${prefix}.limits`}
                    addLabel="Add limit"
                    disabled={doc.saving}
                    items={selectedProject.limits ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        limits: next,
                      }))
                    }
                  />

                  <StringListField
                    label="Stack chips"
                    fieldPath={`${prefix}.stack`}
                    addLabel="Add stack item"
                    disabled={doc.saving}
                    items={selectedProject.stack ?? []}
                    errorsByPath={errors}
                    onChange={(next) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        stack: next,
                      }))
                    }
                  />
                </div>
              </details>

              <details className="rounded-sm border border-border bg-bg/50 p-4">
                <summary className="cursor-pointer font-mono text-xs uppercase tracking-widest text-gold">
                  Links and media
                </summary>
                <div className="mt-4 space-y-5">
                  <ObjectListField<ProjectLink>
                    label="Links"
                    fieldPath={`${prefix}.links`}
                    addLabel="Add link"
                    disabled={doc.saving}
                    items={selectedProject.links ?? []}
                    errorsByPath={errors}
                    createEmpty={() => ({
                      kind: "repo",
                      label: "",
                      href: "",
                    })}
                    isNonEmpty={(item) =>
                      item.label.trim().length > 0 ||
                      item.href.trim().length > 0
                    }
                    onChange={(nextLinks) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        links: nextLinks,
                      }))
                    }
                    renderItem={(item, idx, updateItem) => (
                      <div className="grid gap-3 sm:grid-cols-3">
                        <SelectField
                          label="Kind"
                          fieldPath={`${prefix}.links.${idx}.kind`}
                          options={LINK_KIND_OPTIONS}
                          required
                          disabled={doc.saving}
                          value={item.kind}
                          error={errors[`${prefix}.links.${idx}.kind`]}
                          onChange={(value) =>
                            updateItem({
                              ...item,
                              kind: value as ProjectLink["kind"],
                            })
                          }
                        />
                        <TextField
                          label="Label"
                          fieldPath={`${prefix}.links.${idx}.label`}
                          required
                          disabled={doc.saving}
                          value={item.label}
                          error={errors[`${prefix}.links.${idx}.label`]}
                          onChange={(value) =>
                            updateItem({ ...item, label: value })
                          }
                        />
                        <TextField
                          label="URL (https:// or /path)"
                          fieldPath={`${prefix}.links.${idx}.href`}
                          type="url"
                          required
                          disabled={doc.saving}
                          value={item.href}
                          error={errors[`${prefix}.links.${idx}.href`]}
                          onChange={(value) =>
                            updateItem({ ...item, href: value })
                          }
                        />
                      </div>
                    )}
                  />

                  <ObjectListField<ProjectMedia>
                    label="Media"
                    fieldPath={`${prefix}.media`}
                    addLabel="Add media"
                    disabled={doc.saving}
                    items={selectedProject.media ?? []}
                    errorsByPath={errors}
                    createEmpty={() => ({
                      type: "placeholder",
                      caption: "",
                    })}
                    isNonEmpty={(item) => {
                      if (item.type === "image") {
                        return (
                          item.src.trim().length > 0 ||
                          item.alt.trim().length > 0
                        );
                      }
                      if (item.type === "video") {
                        return (
                          item.id.trim().length > 0 ||
                          item.title.trim().length > 0
                        );
                      }
                      return item.caption.trim().length > 0;
                    }}
                    onChange={(nextMedia) =>
                      updateSelectedProject((current) => ({
                        ...current,
                        media: nextMedia,
                      }))
                    }
                    renderItem={(item, idx, updateItem) => (
                      <div className="space-y-3">
                        <SelectField
                          label="Media type"
                          fieldPath={`${prefix}.media.${idx}.type`}
                          options={MEDIA_TYPE_OPTIONS}
                          required
                          disabled={doc.saving}
                          value={item.type}
                          error={errors[`${prefix}.media.${idx}.type`]}
                          onChange={(value) => {
                            if (value === "image") {
                              updateItem({ type: "image", src: "", alt: "" });
                            } else if (value === "video") {
                              updateItem({
                                type: "video",
                                provider: "youtube",
                                id: "",
                                title: "",
                              });
                            } else {
                              updateItem({
                                type: "placeholder",
                                caption: "",
                              });
                            }
                          }}
                        />

                        {item.type === "image" && (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <TextField
                              label="Image URL (https:// or /path)"
                              fieldPath={`${prefix}.media.${idx}.src`}
                              type="url"
                              required
                              disabled={doc.saving}
                              value={item.src}
                              error={errors[`${prefix}.media.${idx}.src`]}
                              onChange={(value) =>
                                updateItem({ ...item, src: value })
                              }
                            />
                            <TextField
                              label="Alt text"
                              fieldPath={`${prefix}.media.${idx}.alt`}
                              required
                              disabled={doc.saving}
                              value={item.alt}
                              error={errors[`${prefix}.media.${idx}.alt`]}
                              onChange={(value) =>
                                updateItem({ ...item, alt: value })
                              }
                            />
                          </div>
                        )}

                        {item.type === "video" && (
                          <div className="grid gap-3 sm:grid-cols-3">
                            <SelectField
                              label="Provider"
                              fieldPath={`${prefix}.media.${idx}.provider`}
                              options={VIDEO_PROVIDER_OPTIONS}
                              required
                              disabled={doc.saving}
                              value={item.provider}
                              error={errors[`${prefix}.media.${idx}.provider`]}
                              onChange={(value) =>
                                updateItem({
                                  ...item,
                                  provider: value as "youtube" | "drive",
                                })
                              }
                            />
                            <TextField
                              label="Video ID"
                              fieldPath={`${prefix}.media.${idx}.id`}
                              required
                              disabled={doc.saving}
                              value={item.id}
                              error={errors[`${prefix}.media.${idx}.id`]}
                              onChange={(value) =>
                                updateItem({ ...item, id: value })
                              }
                            />
                            <TextField
                              label="Title"
                              fieldPath={`${prefix}.media.${idx}.title`}
                              required
                              disabled={doc.saving}
                              value={item.title}
                              error={errors[`${prefix}.media.${idx}.title`]}
                              onChange={(value) =>
                                updateItem({ ...item, title: value })
                              }
                            />
                          </div>
                        )}

                        {item.type === "placeholder" && (
                          <TextField
                            label="Caption"
                            fieldPath={`${prefix}.media.${idx}.caption`}
                            required
                            disabled={doc.saving}
                            value={item.caption}
                            error={errors[`${prefix}.media.${idx}.caption`]}
                            onChange={(value) =>
                              updateItem({ ...item, caption: value })
                            }
                          />
                        )}
                      </div>
                    )}
                  />
                </div>
              </details>
            </div>
          ) : (
            <p className="text-sm text-muted">
              Select a project on the left or add a new one.
            </p>
          )}
        </div>
      )}
    </EditorShell>
  );
}
