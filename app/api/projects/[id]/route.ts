// app/api/projects/[id]/route.ts - Fixed for Next.js 15
import { NextRequest, NextResponse } from 'next/server'
import { MongoClient, ObjectId } from 'mongodb'
import clientPromise from '@/lib/mongodb'
import config from '@/lib/config'
import { requireAdmin } from '@/lib/apiGuards';
import { buildProjectUpdate } from '@/lib/projectUpdate';
import { error as logError, info as logInfo } from '@/lib/logger'

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(
  request: NextRequest,
  context: RouteParams
) {
  // SECURITY (messmass#386): require an authenticated admin session.
  const __denied = await requireAdmin();
  if (__denied) return __denied;

  const client = await clientPromise

  try {
    const { id } = await context.params

    const db = client.db(config.dbName)
    const collection = db.collection('projects')
    
    const query = ObjectId.isValid(id)
      ? { _id: new ObjectId(id) }
      : { $or: [{ slug: id }, { viewSlug: id }, { editSlug: id }] };
    
    const project = await collection.findOne(query);
    
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }

    // Populate partner details if present as IDs
    const partnersCol = db.collection('partners');
    if (project.partner1Id && !project.partner1 && ObjectId.isValid(String(project.partner1Id))) {
      project.partner1 = await partnersCol.findOne(
        { _id: new ObjectId(String(project.partner1Id)) },
        { projection: { name: 1, emoji: 1, logoUrl: 1 } }
      );
    }
    if (project.partner2Id && !project.partner2 && ObjectId.isValid(String(project.partner2Id))) {
      project.partner2 = await partnersCol.findOne(
        { _id: new ObjectId(String(project.partner2Id)) },
        { projection: { name: 1, emoji: 1, logoUrl: 1 } }
      );
    }

    // Populate organization details if present as ID
    if (project.organizationId && !project.organization && ObjectId.isValid(String(project.organizationId))) {
      project.organization = await db.collection('organizations').findOne(
        { _id: new ObjectId(String(project.organizationId)) },
        { projection: { name: 1, slug: 1, logoUrl: 1 } }
      );
    }
    
    return NextResponse.json({
      success: true,
      project
    });
  } catch (error) {
    logError('Error fetching project', { context: 'projects/[id]' }, error instanceof Error ? error : new Error(String(error)))
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to fetch project',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  } finally {
    // Shared client managed by lib/mongodb; no manual close.
  }
}

export async function PUT(
  request: NextRequest,
  context: RouteParams
) {
  // SECURITY (messmass#386): require an authenticated admin session.
  const __denied = await requireAdmin();
  if (__denied) return __denied;

  const client = await clientPromise

  try {
    const { id } = await context.params
    const updateData = await request.json()
    logInfo('Updating project', { context: 'projects/[id]', projectId: id })
    
    const db = client.db(config.dbName)
    const collection = db.collection('projects')
    
    const existingProject = await collection.findOne({ _id: new ObjectId(id) })
    if (!existingProject) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      )
    }

    const layout = updateData.clickerSetId;
    if (layout !== undefined && layout !== null && layout !== '') {
      if (typeof layout !== 'string' || !ObjectId.isValid(layout) ||
          !(await db.collection('clickerSets').findOne({ _id: new ObjectId(layout) }, { projection: { _id: 1 } }))) {
        return NextResponse.json({ success: false, error: 'Select an existing Stats Recorder layout.' }, { status: 400 });
      }
    }

    const updateOps = buildProjectUpdate(existingProject, updateData)

    const result = await collection.updateOne(
      { _id: new ObjectId(id) },
      updateOps
    )
    
    if (result.matchedCount === 0) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      )
    }
    
    // Fetch updated project
    const updatedProject = await collection.findOne({ _id: new ObjectId(id) })
    logInfo('Project updated successfully', { context: 'projects/[id]', projectId: id })
    
    // WHAT: Log notification for stats update
    // WHY: Notify all users when project statistics are modified
    try {
      const { getCurrentActor, createNotification } = await import('@/lib/notificationUtils');
      const actor = await getCurrentActor();

      await createNotification(db, {
        activityType: 'edit-stats',
        actorId: actor.id,
        actorName: actor.name,
        projectId: id,
        projectName: existingProject.eventName || 'Unknown Project',
        projectSlug: existingProject.viewSlug || null
      });
    } catch (notifError) {
      logError('Failed to create notification', { context: 'projects/[id]', projectId: id }, notifError instanceof Error ? notifError : new Error(String(notifError)));
      // Don't fail the request if notification fails
    }
    
    return NextResponse.json({
      success: true,
      project: updatedProject
    })
  } catch (error) {
    logError('Error updating project', { context: 'projects/[id]' }, error instanceof Error ? error : new Error(String(error)))
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to update project',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  } finally {
    // Shared client managed by lib/mongodb; no manual close.
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteParams
) {
  // SECURITY (messmass#386): require an authenticated admin session.
  const __denied = await requireAdmin();
  if (__denied) return __denied;

  const client = await clientPromise

  try {
    const { id } = await context.params
    logInfo('Deleting project', { context: 'projects/[id]', projectId: id })
    
    const db = client.db(config.dbName)
    const collection = db.collection('projects')
    
    const result = await collection.deleteOne({ _id: new ObjectId(id) })
    
    if (result.deletedCount === 0) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      )
    }
    
    logInfo('Project deleted successfully', { context: 'projects/[id]', projectId: id })
    
    return NextResponse.json({
      success: true,
      message: 'Project deleted successfully'
    })
  } catch (error) {
    logError('Error deleting project', { context: 'projects/[id]' }, error instanceof Error ? error : new Error(String(error)))
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to delete project',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  } finally {
    // Shared client managed by lib/mongodb; no manual close.
  }
}