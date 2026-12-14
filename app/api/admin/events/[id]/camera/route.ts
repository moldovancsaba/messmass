// GET & POST /api/admin/events/[id]/camera
// AUTH: requireAdmin()
// WHAT: Event-scoped Camera workspace endpoint — returns link status, resolved
//     frame-context (teams, logos, template, style), and live camera_* counters,
//     and supports one-click Provision / Sync into Camera.

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import { cameraConfigured } from '@/lib/cameraClient';
import { provisionCameraEventForProject } from '@/lib/cameraProvision';
import { buildCameraFrameContext } from '@/lib/cameraFrameContext';

export const dynamic = 'force-dynamic';

async function findProjectById(id: string) {
  if (!ObjectId.isValid(id)) return null;
  const db = await getDb();
  return db.collection('projects').findOne({ _id: new ObjectId(id) });
}

function extractCameraStats(stats: Record<string, unknown> | undefined) {
  const result: Record<string, number> = {};
  if (!stats || typeof stats !== 'object') return result;
  for (const [key, value] of Object.entries(stats)) {
    if (key.startsWith('camera_') && typeof value === 'number' && Number.isFinite(value)) {
      result[key] = value;
    }
  }
  return result;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const project = await findProjectById(id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
    }

    const db = await getDb();
    const frameContext = await buildCameraFrameContext(db, id);
    const cameraRef = (project.externalRefs as { camera?: { eventId?: string; mongoId?: string; provisionedAt?: string } } | undefined)?.camera;

    return NextResponse.json({
      success: true,
      cameraConfigured: cameraConfigured(),
      event: {
        _id: String(project._id),
        eventName: String(project.eventName || 'Untitled Event'),
        eventDate: project.eventDate ? String(project.eventDate) : null,
        viewSlug: project.viewSlug ? String(project.viewSlug) : null,
        editSlug: project.editSlug ? String(project.editSlug) : null,
      },
      link: {
        linked: Boolean(cameraRef?.eventId),
        eventId: cameraRef?.eventId || null,
        mongoId: cameraRef?.mongoId || null,
        provisionedAt: cameraRef?.provisionedAt || null,
      },
      frameContext,
      cameraStats: extractCameraStats(project.stats as Record<string, unknown> | undefined),
    });
  } catch (error) {
    console.error('Failed to load event camera workspace:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load Camera status for this event' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const project = await findProjectById(id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const action = body?.action === 'sync' ? 'sync' : 'provision';

    if (!cameraConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: 'Camera integration is not configured in this environment.',
          reason: 'camera_not_configured',
        },
        { status: 503 }
      );
    }

    const db = await getDb();
    const result = await provisionCameraEventForProject(db, project);

    if (!result.provisioned) {
      const reasonMessages: Record<string, string> = {
        no_partner: 'Assign at least one partner/club to this event before provisioning in Camera.',
        partner_unresolved: 'The assigned partner could not be resolved in Camera.',
        invalid_partner: 'The event has an invalid partner reference.',
        camera_not_configured: 'Camera integration is not configured.',
      };
      return NextResponse.json(
        {
          success: false,
          action,
          provisioned: false,
          reason: result.reason || 'unknown',
          error: reasonMessages[result.reason || ''] || `Camera ${action} failed (${result.reason || 'unknown'})`,
        },
        { status: 400 }
      );
    }

    const updated = await db.collection('projects').findOne({ _id: new ObjectId(id) });
    const cameraRef = (updated?.externalRefs as { camera?: { eventId?: string; mongoId?: string; provisionedAt?: string } } | undefined)?.camera;

    return NextResponse.json({
      success: true,
      action,
      provisioned: true,
      cameraEventId: result.cameraEventId || cameraRef?.eventId || null,
      link: {
        linked: Boolean(cameraRef?.eventId),
        eventId: cameraRef?.eventId || null,
        mongoId: cameraRef?.mongoId || null,
        provisionedAt: cameraRef?.provisionedAt || null,
      },
    });
  } catch (error) {
    console.error('Failed to provision/sync event to Camera:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Camera sync failed',
      },
      { status: 500 }
    );
  }
}
