import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ink-950 px-4 text-ink-100">
      <div className="w-full max-w-sm rounded-xl border border-ink-line bg-ink-900 p-6 text-center shadow-xl">
        <p className="font-mono text-xs text-ink-50">404</p>
        <h1 className="mt-2 text-base font-semibold">Page not found</h1>
        <p className="mt-1.5 text-xs text-ink-400">
          Return to the Kestrel whiteboard to start an investigation.
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center justify-center rounded-lg bg-ink-50 px-4 py-2 text-xs font-semibold text-ink-950 hover:bg-ink-200"
        >
          Open Whiteboard
        </Link>
      </div>
    </main>
  );
}
