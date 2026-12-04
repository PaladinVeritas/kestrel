import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-obsidian px-4 text-zinc-100">
      <div className="w-full max-w-sm rounded-xl border border-hairline bg-slatecard p-6 text-center shadow-xl">
        <p className="font-mono text-xs text-amberlink">404</p>
        <h1 className="mt-2 text-base font-semibold">Page not found</h1>
        <p className="mt-1.5 text-xs text-zinc-400">
          Return to the Kestrel whiteboard to start an investigation.
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center justify-center rounded-lg bg-amberlink px-4 py-2 text-xs font-semibold text-obsidian hover:bg-amber-400"
        >
          Open Whiteboard
        </Link>
      </div>
    </main>
  );
}
