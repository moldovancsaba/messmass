import { NextRequest, NextResponse } from 'next/server';
import { getInteractiveReportData } from '@/lib/interactiveReportAggregator';
import { interactiveScopeAccess } from '@/lib/interactiveReportAccess';
import { getDb } from '@/lib/db';
import { error as logError } from '@/lib/logger';

// Built from many events on the first request; the host default of 15 seconds is too short for it
export const maxDuration = 60;

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ partnerSlug: string }> }
) {
  try {
    const { partnerSlug } = await params;
    if (!partnerSlug) {
      return NextResponse.json({ success: false, error: 'Slug is required' }, { status: 400, headers: NO_STORE });
    }

    // WHAT: The report's page gate first, over every alias of the scope (security-embargo issue 6).
    // WHY: This feed served every interactive report to anyone; the pages that poll it are gated,
    //     and a visitor who passed one of them keeps polling with the grant that page issued.
    //     Nothing is aggregated on the denied path.
    const denied = await interactiveScopeAccess(await getDb(), decodeURIComponent(partnerSlug));
    if (denied) return denied;

    const data = await getInteractiveReportData(partnerSlug);
    if (!data) {
      return NextResponse.json({ success: false, error: 'Report not found' }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json(data, { headers: NO_STORE });
  } catch (err: unknown) {
    logError('Interactive report API error', { context: 'interactive-report' }, err instanceof Error ? err : new Error(String(err)));
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500, headers: NO_STORE });
  }
}
