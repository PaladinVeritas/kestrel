import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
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
    'Federated investigative search across 26 public archives, registries, domains, @handles, FOIA files, and forums — mapped onto one whiteboard.',
  icons: {
    icon: '/brand/kestrel-mark-128.png',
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
      'Federated investigative search across 26 public archives, registries, domains, and forums.',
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
      className={`dark ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-obsidian font-sans text-zinc-100 antialiased selection:bg-amberlink/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
