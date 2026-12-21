import Link from "next/link";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="flex min-h-svh flex-col items-center justify-center bg-bg px-6 py-20 text-center text-text"
    >
      <div className="w-full max-w-md space-y-5 rounded-md border border-border border-t-2 border-t-accent bg-surface p-8">
        <span className="block font-mono text-xs uppercase tracking-[0.2em] text-gold">
          404
        </span>
        <h1 className="font-heading text-4xl font-bold uppercase tracking-wide text-text">
          Page not found
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          The page you requested could not be found.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-sm border border-gold/60 bg-bg px-5 py-2.5 font-mono text-xs uppercase tracking-wider text-gold transition-colors hover:border-gold hover:text-text"
          >
            Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
