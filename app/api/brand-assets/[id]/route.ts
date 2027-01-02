// app/api/brand-assets/[id]/route.ts
// WHAT: Delete or update a single brand asset.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { info as logInfo, error as logError } from '@/lib/logger';
import { ObjectId } from 'mongodb';
import { BrandBackupError, backupBrandAsset } from '@/lib/brands/mergeBrands';
import { requireAdmin } from '@/lib/apiGuards';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin();
  if (authError) return authError;
  try {
    const { id } = await params;
    // WHY: messmass issue 621: one configured database only (getDb); the second delete on a
    //     hardcoded 'messmass' database reached production from any local or preview run.
    const db = await getDb();

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { canonicalSlug: id };

    const existing = await db.collection('brand_assets').findOne(query);
    // The record as it was, before it is removed. Without the copy nothing is deleted.
    if (existing) await backupBrandAsset(db, existing, 'pre-delete');

    const result = await db.collection('brand_assets').deleteOne(query);
    logInfo('brand_assets.deleted', { context: 'brand-assets', deletedCount: result.deletedCount });

    return NextResponse.json({ success: true, deletedId: id, deletedCount: result.deletedCount });
  } catch (err: unknown) {
    logError('Failed to delete brand asset', { context: 'brand-assets' }, err instanceof Error ? err : new Error(String(err)));
    if (err instanceof BrandBackupError) {
      return NextResponse.json(
        { success: false, code: 'backup_failed', error: 'Nothing was deleted: the backup could not be written. Please try again.' },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
