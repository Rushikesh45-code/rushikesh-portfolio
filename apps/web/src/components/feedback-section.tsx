"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Reveal } from "@/components/reveal";
import { submitFeedback } from "@/lib/api-client";
import {
  FEEDBACK_MESSAGE_MAX,
  computeElapsedMs,
  formatFeedbackCounter,
  getFeedbackErrorMessage,
  mapFeedbackApiDetails,
  validateFeedbackForm,
  type FeedbackFieldErrors,
} from "@/lib/feedback-utils";

export function FeedbackSection() {
  const nameId = useId();
  const emailId = useId();
  const emailHintId = useId();
  const emailErrorId = useId();
  const messageId = useId();
  const messageErrorId = useId();
  const websiteId = useId();

  const mountedAtRef = useRef<number>(0);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");

  const [fieldErrors, setFieldErrors] = useState<FeedbackFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    mountedAtRef.current = Date.now();
  }, []);

  function handleReset() {
    setName("");
    setEmail("");
    setMessage("");
    setWebsite("");
    setFieldErrors({});
    setFormError(null);
    setSubmitted(false);
    mountedAtRef.current = Date.now();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const elapsedMs = computeElapsedMs(mountedAtRef.current, Date.now());
    const validation = validateFeedbackForm({
      message,
      name,
      email,
      website,
      elapsedMs,
    });

    if (!validation.ok) {
      setFieldErrors(validation.fieldErrors);
      setFormError("Please check the highlighted fields below.");
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    try {
      const result = await submitFeedback({
        message,
        name,
        email,
        website,
        elapsedMs,
      });

      if (result.ok) {
        setSubmitted(true);
        return;
      }

      if (result.kind === "validation_failed") {
        setFieldErrors(mapFeedbackApiDetails(result.details));
      }

      setFormError(getFeedbackErrorMessage(result.kind));
    } finally {
      setSubmitting(false);
    }
  }

  const emailDescribedBy =
    [emailHintId, fieldErrors.email ? emailErrorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <Reveal delay={0.1}>
      <section
        id="feedback"
        aria-labelledby="feedback-heading"
        className="scroll-mt-20 space-y-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
          <div className="space-y-1">
            <h2
              id="feedback-heading"
              className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
            >
              Feedback
            </h2>
            <p className="text-sm leading-relaxed text-muted">
              Spotted a bug or have a suggestion? Tell me here.
            </p>
          </div>
        </div>

        <div className="rounded-md border border-border bg-surface p-6">
          {submitted ? (
            <div role="status" className="space-y-4">
              <p className="text-base text-text">
                Thanks. Your feedback was sent.
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="cursor-pointer rounded-sm border border-border bg-bg px-4 py-2 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none"
              >
                Send another
              </button>
            </div>
          ) : (
            <form
              noValidate
              onSubmit={handleSubmit}
              className="relative space-y-5 overflow-hidden"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-[9999px] h-px w-px overflow-hidden opacity-0"
              >
                <label htmlFor={websiteId}>Website</label>
                <input
                  id={websiteId}
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor={nameId}
                    className="block font-mono text-xs uppercase tracking-wider text-muted"
                  >
                    Name (optional)
                  </label>
                  <input
                    id={nameId}
                    type="text"
                    name="name"
                    maxLength={80}
                    disabled={submitting}
                    value={name}
                    aria-invalid={fieldErrors.name ? true : undefined}
                    onChange={(event) => {
                      setName(event.target.value);
                      if (fieldErrors.name) {
                        setFieldErrors((prev) => ({ ...prev, name: undefined }));
                      }
                    }}
                    className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-base text-text focus:border-gold focus:outline-none disabled:opacity-60 sm:text-sm"
                  />
                  {fieldErrors.name && (
                    <p className="text-xs text-accent">{fieldErrors.name}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={emailId}
                    className="block font-mono text-xs uppercase tracking-wider text-muted"
                  >
                    Email (optional)
                  </label>
                  <input
                    id={emailId}
                    type="email"
                    name="email"
                    maxLength={254}
                    disabled={submitting}
                    value={email}
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={emailDescribedBy}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: undefined }));
                      }
                    }}
                    className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-base text-text focus:border-gold focus:outline-none disabled:opacity-60 sm:text-sm"
                  />
                  <p id={emailHintId} className="text-xs text-muted">
                    Only if you want a reply. Only I can see it.
                  </p>
                  {fieldErrors.email && (
                    <p id={emailErrorId} className="text-xs text-accent">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor={messageId}
                    className="block font-mono text-xs uppercase tracking-wider text-muted"
                  >
                    Message <span className="text-accent">*</span>
                  </label>
                  <span
                    className={`font-mono text-[11px] ${
                      message.length > FEEDBACK_MESSAGE_MAX
                        ? "text-accent"
                        : "text-muted"
                    }`}
                  >
                    {formatFeedbackCounter(message)}
                  </span>
                </div>

                <textarea
                  id={messageId}
                  name="message"
                  rows={4}
                  required
                  disabled={submitting}
                  value={message}
                  aria-invalid={fieldErrors.message ? true : undefined}
                  aria-describedby={
                    fieldErrors.message ? messageErrorId : undefined
                  }
                  onChange={(event) => {
                    setMessage(event.target.value);
                    if (fieldErrors.message) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        message: undefined,
                      }));
                    }
                  }}
                  className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-base leading-relaxed text-text focus:border-gold focus:outline-none disabled:opacity-60 sm:text-sm"
                />
                {fieldErrors.message && (
                  <p id={messageErrorId} className="text-xs text-accent">
                    {fieldErrors.message}
                  </p>
                )}
              </div>

              <div
                aria-live="polite"
                className="min-h-5 text-xs text-accent"
              >
                {formError}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-4">
                <p className="max-w-xl text-xs leading-relaxed text-muted">
                  Your email, if you add one, is used only to reply to you and
                  is visible only to me. Ask me to delete your message at any
                  time.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="shrink-0 cursor-pointer rounded-sm border border-accent/70 bg-accent/20 px-4 py-2 font-mono text-xs uppercase tracking-wider text-text transition-colors hover:border-accent hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
                >
                  {submitting ? "Sending…" : "Send feedback"}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </Reveal>
  );
}
