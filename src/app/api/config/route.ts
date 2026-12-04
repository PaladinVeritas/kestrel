import { NextResponse } from 'next/server';
import { isServerWebSearchConfigured } from '@/lib/connectors/freeWeb';
import { getPublicSupportConfig } from '@/lib/supportConfig';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ...getPublicSupportConfig(),
    hasServerCourtListenerToken: Boolean(
      process.env.COURTLISTENER_API_TOKEN?.trim(),
    ),
    hasServerFreeWeb: isServerWebSearchConfigured(),
  });
}
