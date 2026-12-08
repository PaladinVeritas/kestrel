import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// Self-hosted (latin, variable weight) so the Docker build never calls Google Fonts:
// from the server's network it answered with URLs next/font/google can't parse.
const plexSans = localFont({
  src: './fonts/ibm-plex-sans-latin-var.woff2',
  weight: '400 700',
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin-var.woff2',
  weight: '100 800',
  variable: '--font-mono',
  display: 'swap',
});

const plusJakartaSans = localFont({
  src: './fonts/plus-jakarta-sans-latin-var.woff2',
  weight: '400 700',
  variable: '--font-board',
  display: 'swap',
});

function resolveMetadataBase(): URL | undefined {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return undefined;
  try {
    return new URL(raw);
  } catch {
    return undefined;
  }
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: 'Kestrel — Cross-Archive & OSINT Whiteboard',
  description:
    'Federated investigative search across 25 public archives, registries, domains, @handles, FOIA files, and forums — mapped onto one whiteboard.',
  icons: {
    icon: [
      { url: '/brand/kestrel-mark.svg', type: 'image/svg+xml' },
      { url: '/brand/kestrel-mark-128.png', sizes: '128x128', type: 'image/png' },
    ],
    apple: '/brand/kestrel-mark-256.png',
  },
  openGraph: {
    title: 'Kestrel — Cross-Archive & OSINT Whiteboard',
    description:
      'Trace domains, people, @handles, corporate filings, and primary archives in one zero-noise workspace.',
    type: 'website',
    images: [
      {
        url: '/brand/kestrel-og.jpg',
        width: 1200,
        height: 630,
        alt: 'Kestrel — Open-Access Investigative & Archive Search Engine',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Kestrel — Cross-Archive & OSINT Whiteboard',
    description:
      'Federated investigative search across 25 public archives, registries, domains, and forums.',
    images: ['/brand/kestrel-og.jpg'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${plexSans.variable} ${jetbrainsMono.variable} ${plusJakartaSans.variable}`}
    >
      <body className="min-h-screen bg-ink-950 font-sans text-ink-50 antialiased selection:bg-ink-50 selection:text-ink-950">
        {children}
      </body>
    </html>
  );
}
