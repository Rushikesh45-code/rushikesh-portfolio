"use client";

interface ErrorPageProps {
  reset: () => void;
}

export default function ErrorPage({ reset }: ErrorPageProps) {
  return (
    <main
      id="main-content"
      className="flex min-h-svh flex-col items-center justify-center bg-bg px-6 py-20 text-center text-text"
    >
      <div className="w-full max-w-md space-y-5 rounded-md border border-border border-t-2 border-t-accent bg-surface p-8">
        <span className="block font-mono text-xs uppercase tracking-[0.2em] text-gold">
          Temporary issue
        </span>
        <h1 className="font-heading text-4xl font-bold uppercase tracking-wide text-text">
          Something went wrong
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          This section could not be loaded right now. Please try again.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="cursor-pointer rounded-sm border border-gold/60 bg-bg px-5 py-2.5 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold hover:text-text"
          >
            Try again
          </button>
        </div>
      </div>
    </main>
  );
}
