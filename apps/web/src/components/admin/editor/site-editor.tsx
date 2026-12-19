"use client";

import type { SiteConfig, SocialLink } from "@portfolio/shared";
import { useEffect } from "react";
import { EditorShell } from "./editor-shell";
import {
  ObjectListField,
  StringListField,
  TextAreaField,
  TextField,
} from "./fields";
import { useContentDocument } from "./use-content-document";

interface SiteEditorProps {
  discardConfirmOpen: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onRequestBack: () => void;
  onRequestClose: () => void;
  onKeepEditing: () => void;
  onConfirmDiscardAndLeave: () => void;
  closeButtonRef: React.RefObject<HTMLButtonElement | null>;
  titleId: string;
}

export function SiteEditor({
  discardConfirmOpen,
  onDirtyChange,
  onRequestBack,
  onRequestClose,
  onKeepEditing,
  onConfirmDiscardAndLeave,
  closeButtonRef,
  titleId,
}: SiteEditorProps) {
  const doc = useContentDocument<SiteConfig>("site");

  useEffect(() => {
    onDirtyChange(doc.dirty);
  }, [doc.dirty, onDirtyChange]);

  const draft = doc.draft;
  const errors = doc.issuesByPath;

  return (
    <EditorShell
      title="Site text"
      contentKey="site"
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
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Name"
              fieldPath="name"
              required
              disabled={doc.saving}
              value={draft.name}
              error={errors.name}
              onChange={(value) =>
                doc.setDraft((prev) => ({ ...prev, name: value }))
              }
            />

            <TextField
              label="Handle"
              fieldPath="handle"
              required
              disabled={doc.saving}
              value={draft.handle}
              error={errors.handle}
              onChange={(value) =>
                doc.setDraft((prev) => ({ ...prev, handle: value }))
              }
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Role"
              fieldPath="role"
              required
              disabled={doc.saving}
              value={draft.role}
              error={errors.role}
              onChange={(value) =>
                doc.setDraft((prev) => ({ ...prev, role: value }))
              }
            />

            <TextField
              label="Email"
              fieldPath="email"
              type="email"
              required
              disabled={doc.saving}
              value={draft.email}
              error={errors.email}
              hint="This address is shown on the public site (the page hides it from simple scrapers)."
              onChange={(value) =>
                doc.setDraft((prev) => ({ ...prev, email: value }))
              }
            />
          </div>

          <TextAreaField
            label="Tagline"
            fieldPath="tagline"
            required
            showCount
            disabled={doc.saving}
            value={draft.tagline}
            error={errors.tagline}
            onChange={(value) =>
              doc.setDraft((prev) => ({ ...prev, tagline: value }))
            }
          />

          <TextAreaField
            label="Bio"
            fieldPath="bio"
            required
            rows={3}
            showCount
            disabled={doc.saving}
            value={draft.bio}
            error={errors.bio}
            onChange={(value) =>
              doc.setDraft((prev) => ({ ...prev, bio: value }))
            }
          />

          <StringListField
            label="About paragraphs"
            fieldPath="about.paragraphs"
            multiline
            addLabel="Add paragraph"
            hint="Use **text** markers for gold highlights."
            disabled={doc.saving}
            items={draft.about.paragraphs}
            errorsByPath={errors}
            onChange={(nextParagraphs) =>
              doc.setDraft((prev) => ({
                ...prev,
                about: { ...prev.about, paragraphs: nextParagraphs },
              }))
            }
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Location"
              fieldPath="location"
              required
              disabled={doc.saving}
              value={draft.location}
              error={errors.location}
              onChange={(value) =>
                doc.setDraft((prev) => ({ ...prev, location: value }))
              }
            />

            <TextField
              label="Availability"
              fieldPath="availability"
              required
              disabled={doc.saving}
              value={draft.availability}
              error={errors.availability}
              onChange={(value) =>
                doc.setDraft((prev) => ({ ...prev, availability: value }))
              }
            />
          </div>

          <ObjectListField<SocialLink>
            label="Social links"
            fieldPath="socials"
            addLabel="Add social link"
            disabled={doc.saving}
            items={draft.socials}
            errorsByPath={errors}
            createEmpty={() => ({ label: "", href: "" })}
            isNonEmpty={(item) =>
              item.label.trim().length > 0 || item.href.trim().length > 0
            }
            onChange={(nextSocials) =>
              doc.setDraft((prev) => ({ ...prev, socials: nextSocials }))
            }
            renderItem={(item, idx, updateItem) => (
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  label="Label"
                  fieldPath={`socials.${idx}.label`}
                  required
                  disabled={doc.saving}
                  value={item.label}
                  error={errors[`socials.${idx}.label`]}
                  onChange={(value) => updateItem({ ...item, label: value })}
                />
                <TextField
                  label="URL (https:// or /path)"
                  fieldPath={`socials.${idx}.href`}
                  type="url"
                  required
                  disabled={doc.saving}
                  value={item.href}
                  error={errors[`socials.${idx}.href`]}
                  onChange={(value) => updateItem({ ...item, href: value })}
                />
              </div>
            )}
          />
        </div>
      )}
    </EditorShell>
  );
}
