// WHAT: API for managing project-partner relationships
// WHY: Enable manual assignment of partner1/partner2 for template inheritance
// HOW: GET (list projects), PUT (update partners)

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { syncProjectToV3Activity, syncPartnerToV3Entity } from '@/lib/v3/syncEngine';
import { error as logError, info as logInfo } from '@/lib/logger';
import { getAdminUser } from '@/lib/auth';
import { projectPartnerId } from '@/lib/projectPartnerRef';

/**
 * GET /api/admin/project-partners
 * 
 * WHAT: List all projects with partner info
 * WHY: Admin UI needs to display current relationships
 */
export async function GET() {
  // SECURITY (messmass#386): admin-only read; the file-level sweep missed
  // this GET because other handlers here already carried a guard.
  const __denied = await requireAdmin();
  if (__denied) return __denied;

  try {
    const db = await getDb();
    const projectsCollection = db.collection('projects');

    // Fetch all projects sorted by newest first
    const projects = await projectsCollection
      .find({}, { projection: { eventName: 1, editSlug: 1, partner1: 1, partner2: 1, partner1Id: 1, partner2Id: 1, createdAt: 1 } })
      .sort({ createdAt: -1 })
      .toArray();

    return NextResponse.json({
      success: true,
      projects: projects.map(p => ({
        _id: p._id.toString(),
        eventName: p.eventName,
        editSlug: p.editSlug,
        partner1: projectPartnerId(p, 'home')?.toString() || null,
        partner2: projectPartnerId(p, 'visitor')?.toString() || null,
        createdAt: p.createdAt
      }))
    });

  } catch (error) {
    console.error('Failed to fetch projects:', error);
    return NextResponse.json({
      success: false,
      error: 'Failed to fetch projects'
    }, { status: 500 });
  }
}

/**
 * PUT /api/admin/project-partners
 * 
 * WHAT: Update project's partner relationships
 * WHY: Admin needs to manually assign or change partners
 * 
 * Body: { projectId: string, partner1Id: string | null, partner2Id: string | null }
 */
export async function PUT(request: NextRequest) {
  // SECURITY (messmass#350): admin-only mutation. This gap was invisible to the
  // file-level mutation sweep because the GET above already imports/calls
  // requireSession — the sweep saw the primitive in-file and passed the whole
  // file while this PUT mutated project<->partner links unauthenticated.
  const __denied = await requireAdmin();
  if (__denied) return __denied;

  try {
    const body = await request.json();
    const { projectId, partner1Id, partner2Id } = body;

    if (!projectId || !ObjectId.isValid(projectId)) {
      return NextResponse.json({
        success: false,
        error: 'Invalid project ID'
      }, { status: 400 });
    }

    // Validate partner IDs if provided
    if (partner1Id && !ObjectId.isValid(partner1Id)) {
      return NextResponse.json({
        success: false,
        error: 'Invalid partner1 ID'
      }, { status: 400 });
    }

    if (partner2Id && !ObjectId.isValid(partner2Id)) {
      return NextResponse.json({
        success: false,
        error: 'Invalid partner2 ID'
      }, { status: 400 });
    }

    const db = await getDb();
    const projectsCollection = db.collection('projects');

    // Build update object
    const update: any = {};
    
    if (partner1Id) {
      update.partner1 = new ObjectId(partner1Id);
    } else {
      update.$unset = { partner1: '' };
    }

    if (partner2Id) {
      update.partner2 = new ObjectId(partner2Id);
    } else if (!update.$unset) {
      update.$unset = { partner2: '' };
    } else {
      update.$unset.partner2 = '';
    }

    // Separate $set and $unset operations
    const setFields: any = {};
    const unsetFields: any = {};

    if (partner1Id) {
      setFields.partner1 = new ObjectId(partner1Id);
      setFields.partner1Id = new ObjectId(partner1Id);
    } else {
      unsetFields.partner1 = '';
      unsetFields.partner1Id = '';
    }

    if (partner2Id) {
      setFields.partner2 = new ObjectId(partner2Id);
      setFields.partner2Id = new ObjectId(partner2Id);
    } else {
      unsetFields.partner2 = '';
      unsetFields.partner2Id = '';
    }

    const updateOperation: any = {};
    if (Object.keys(setFields).length > 0) {
      updateOperation.$set = setFields;
    }
    if (Object.keys(unsetFields).length > 0) {
      updateOperation.$unset = unsetFields;
    }

    // Update project
    const result = await projectsCollection.updateOne(
      { _id: new ObjectId(projectId) },
      updateOperation
    );

    if (result.matchedCount === 0) {
      return NextResponse.json({
        success: false,
        error: 'Project not found'
      }, { status: 404 });
    }

    // WHAT: Sync to V3
    // WHY: Ensure partner associations are reflected in V3 Activities
    try {
      const updatedProject = await projectsCollection.findOne({ _id: new ObjectId(projectId) });
      if (updatedProject) {
        await syncProjectToV3Activity(updatedProject);
      }
    } catch (err) {
      logError('V3 Sync failed for project partners update', { context: 'admin/project-partners', projectId }, err as Error);
    }

    return NextResponse.json({
      success: true,
      updated: result.modifiedCount
    });

  } catch (error) {
    console.error('Failed to update project partners:', error);
    return NextResponse.json({
      success: false,
      error: 'Failed to update partners'
    }, { status: 500 });
  }
}
