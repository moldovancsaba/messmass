import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/fanmassIntegration';
import { DRIVE_PHOTOS_COLLECTION } from '@/lib/fanmassDrivePhotos';
import { NextResponse } from 'next/server';
import { getAdminUser } from '@/lib/auth';
import { listFanmassPhotoAnalysisDetails } from '@/lib/fanmassPhotoAnalyses';
import { outsideScope, resolveAnalyticsScope } from '@/lib/auth/analyticsScope';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ eventId: string }> },
) {
  try {
    const user = await getAdminUser();
    if (!user) {
      return NextResponse.json(
        { success: false, error: { code: 'UNAUTHENTICATED', message: 'Sign in to view photo analysis.' } },
        { status: 401 },
      );
    }
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return NextResponse.json(
        { success: false, error: 'Administrator access required.' },
        { status: 403 },
      );
    }
    const { eventId } = await params;
    const outside = outsideScope(await resolveAnalyticsScope(user), { events: [eventId] });
    if (outside) return outside;
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit')) || 100;
    const offset = Number(url.searchParams.get('offset')) || 0;
    if (url.searchParams.get('source') === 'upload') {
      if (!ObjectId.isValid(eventId)) return NextResponse.json({ success: false, error: 'Invalid event ID' }, { status: 422 });
      const collection = (await getDb()).collection(DRIVE_PHOTOS_COLLECTION);
      const filter = { eventId, 'optIn.basis': 'messmass_upload_consent' };
      const index = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
      const [total, photos] = await Promise.all([
        collection.countDocuments(filter),
        collection.find(filter, { projection: { analysis: 1, uploadDetails: 1 } }).sort({ _id: 1 }).skip(index).limit(1).toArray(),
      ]);
      return NextResponse.json({ success: true, data: { eventId, total, photos, offset: index, limit: 1 } });
    }
    const result = await listFanmassPhotoAnalysisDetails(eventId, { limit, offset });
    return NextResponse.json({ success: true, data: { eventId, ...result } });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    const code = (error as { code?: string }).code ?? 'AI_PHOTO_RESULTS_FAILED';
    return NextResponse.json(
      { success: false, error: { code, message: error instanceof Error ? error.message : 'Could not load photo analysis.' } },
      { status },
    );
  }
}
