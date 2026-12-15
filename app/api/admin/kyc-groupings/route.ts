// app/api/admin/kyc-groupings/route.ts
// WHAT: Read and manage configurable KYC report grouping presets (Age brackets,
//     Emotion Valence, Merchandise Value Tiers, Social Group Size, Brand
//     Placement, Brand Safety Risk Tiers) globally or per partner.
// AUTH: GET allows admin/superadmin; PUT/POST/DELETE require requireAdmin.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import {
  DEFAULT_KYC_GROUPING_PRESETS,
  KYC_GROUPINGS_COLLECTION,
  loadKycGroupingPresets,
  validateKycGroupingPreset,
} from '@/lib/kycGroupings';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const db = await getDb();
    const url = new URL(request.url);
    const partnerId = url.searchParams.get('partnerId')?.trim() || null;
    const presets = await loadKycGroupingPresets(db, partnerId);
    return NextResponse.json({
      success: true,
      presets,
      defaults: DEFAULT_KYC_GROUPING_PRESETS,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load KYC grouping presets.' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    const validated = validateKycGroupingPreset(body);
    if (!validated.ok) {
      return NextResponse.json({ success: false, error: validated.error }, { status: 400 });
    }

    const db = await getDb();
    const now = new Date().toISOString();
    const doc = { ...validated.preset, updatedAt: now };

    await db.collection(KYC_GROUPINGS_COLLECTION).updateOne(
      {
        id: doc.id,
        scope: doc.scope,
        partnerId: doc.partnerId ?? null,
      },
      {
        $set: doc,
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );

    return NextResponse.json({ success: true, preset: doc });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save KYC grouping preset.' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim() || '';
    const scope = url.searchParams.get('scope') === 'partner' ? 'partner' : 'global';
    const partnerId = scope === 'partner' ? url.searchParams.get('partnerId')?.trim() || null : null;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Preset id is required.' }, { status: 400 });
    }

    const db = await getDb();
    await db.collection(KYC_GROUPINGS_COLLECTION).deleteOne({
      id,
      scope,
      partnerId: partnerId ?? null,
    });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete KYC grouping preset.' },
      { status: 500 },
    );
  }
}
