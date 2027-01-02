import { NextRequest, NextResponse } from 'next/server';
import { secretsMatch } from '@/lib/security/integrationSecret';

export function requireMessmassPrivacyErasureSecret(
  request: NextRequest,
  configured: string | undefined,
): NextResponse | null {
  if (secretsMatch(request.headers.get('x-sso-privacy-secret'), configured)) return null;
  return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
}
