"use client";

interface GlobalErrorProps {
  reset: () => void;
}

export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center bg-[#0B0B0C] px-6 py-20 text-center text-[#ECE8E1] antialiased">
        <main className="w-full max-w-md space-y-5 rounded-md border border-[#27272A] border-t-2 border-t-[#E8352B] bg-[#151517] p-8">
          <span className="block font-mono text-xs uppercase tracking-[0.2em] text-[#D9A441]">
            Temporary issue
          </span>
          <h1 className="text-3xl font-bold uppercase tracking-wide text-[#ECE8E1]">
            Something went wrong
          </h1>
          <p className="text-sm leading-relaxed text-[#A6A29B]">
            The page encountered an unexpected issue. Please try again.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="cursor-pointer rounded-sm border border-[#D9A441]/60 bg-[#0B0B0C] px-5 py-2.5 font-mono text-xs uppercase tracking-wider text-[#D9A441] transition-colors hover:border-[#D9A441] hover:text-[#ECE8E1]"
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
