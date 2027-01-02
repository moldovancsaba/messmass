import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { getAdminUser } from '@/lib/auth';
import {
  createTemplateDefaults,
} from '@/lib/reportTemplateTypes';
import { withOrgContext } from '@/lib/middleware/v3/orgContext';
import { otherUses, templateUsers, userCount } from '@/lib/reportTemplateUsage';

// WHAT: Report Templates CRUD API
// WHY: Manage report template configurations for partners and events with V3 Org scoping
// HOW: Wrapped with withOrgContext for multi-tenant isolation

/**
 * GET Handler
 */
async function getTemplates(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const orgId = request.headers.get('x-v3-org-id');
    const typeFilter = searchParams.get('type');
    const includeDefault = searchParams.get('includeDefault') !== 'false';
    const includeAssociations = searchParams.get('includeAssociations') !== 'false';

    const db = await getDb();
    const templatesCollection = db.collection('report_templates');

    // Build query
    const query: any = { 
      organizationId: new ObjectId(orgId as string) 
    };
    if (typeFilter && ['event', 'partner', 'global'].includes(typeFilter)) {
      query.type = typeFilter;
    }
    if (!includeDefault) {
      query.isDefault = false;
    }

    const templates = await templatesCollection
      .find(query)
      .sort({ isDefault: -1, name: 1 })
      .toArray();

    if (!includeAssociations) {
      return NextResponse.json({
        success: true,
        templates: templates.map(t => ({
          ...t,
          _id: t._id.toString(),
          styleId: t.styleId ? t.styleId.toString() : null
        })),
        count: templates.length
      });
    }

    const users = await templateUsers(db, templates.map((t) => t._id.toString()));
    const templatesWithAssociations = templates.map((template) => {
      const used = users.get(template._id.toString())!;
      return {
        ...template,
        _id: template._id.toString(),
        styleId: template.styleId ? template.styleId.toString() : null,
        associatedProjects: used.events,
        associatedPartners: used.partners,
        otherUses: otherUses(used),
      };
    });

    return NextResponse.json({
      success: true,
      templates: templatesWithAssociations,
      count: templatesWithAssociations.length
    });

  } catch (error) {
    console.error('❌ Failed to fetch report templates:', error);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST Handler
 */
async function createTemplate(request: Request) {
  try {
    const orgId = request.headers.get('x-v3-org-id') as string;
    const user = await getAdminUser();
    const body = await request.json();

    if (!body.name) return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 });
    if (!Array.isArray(body.dataBlocks)) return NextResponse.json({ success: false, error: 'dataBlocks must be an array' }, { status: 400 });

    const db = await getDb();
    const templatesCollection = db.collection('report_templates');

    if (body.isDefault === true) {
      await templatesCollection.updateMany(
        { isDefault: true, organizationId: new ObjectId(orgId) },
        { $set: { isDefault: false, updatedAt: new Date().toISOString() } }
      );
    }

    const newTemplate = {
      ...createTemplateDefaults(body),
      organizationId: new ObjectId(orgId),
      createdBy: user?.email || 'admin',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const result = await templatesCollection.insertOne(newTemplate as any);
    return NextResponse.json({
      success: true,
      template: { ...newTemplate, _id: result.insertedId.toString() }
    }, { status: 201 });

  } catch (error) {
    console.error('❌ Failed to create template:', error);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PUT Handler
 */
async function updateTemplate(request: Request) {
  try {
    const orgId = request.headers.get('x-v3-org-id') as string;
    const { searchParams } = new URL(request.url);
    const templateId = searchParams.get('templateId');

    if (!templateId || !ObjectId.isValid(templateId)) {
      return NextResponse.json({ success: false, error: 'Valid templateId is required' }, { status: 400 });
    }

    const body = await request.json();
    const db = await getDb();
    const templatesCollection = db.collection('report_templates');

    const existing = await templatesCollection.findOne({ 
      _id: new ObjectId(templateId),
      organizationId: new ObjectId(orgId)
    });
    if (!existing) return NextResponse.json({ success: false, error: 'Template not found' }, { status: 404 });

    if (body.isDefault === true && !existing.isDefault) {
      await templatesCollection.updateMany(
        { _id: { $ne: new ObjectId(templateId) }, isDefault: true, organizationId: new ObjectId(orgId) },
        { $set: { isDefault: false, updatedAt: new Date().toISOString() } }
      );
    }

    const updates: any = { ...body, updatedAt: new Date().toISOString() };
    delete updates._id;
    delete updates.organizationId;
    if (updates.styleId && typeof updates.styleId === 'string' && ObjectId.isValid(updates.styleId)) {
      updates.styleId = new ObjectId(updates.styleId);
    }

    await templatesCollection.updateOne({ _id: new ObjectId(templateId) }, { $set: updates });
    const updated = await templatesCollection.findOne({ _id: new ObjectId(templateId) });

    return NextResponse.json({ success: true, template: { ...updated, _id: templateId } });

  } catch (error) {
    console.error('❌ Failed to update template:', error);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE Handler
 */
async function deleteTemplate(request: Request) {
  try {
    const orgId = request.headers.get('x-v3-org-id') as string;
    const { searchParams } = new URL(request.url);
    const templateId = searchParams.get('templateId');

    if (!templateId || !ObjectId.isValid(templateId)) {
      return NextResponse.json({ success: false, error: 'Valid templateId is required' }, { status: 400 });
    }

    const db = await getDb();
    const templatesCollection = db.collection('report_templates');

    const template = await templatesCollection.findOne({ 
      _id: new ObjectId(templateId),
      organizationId: new ObjectId(orgId)
    });
    if (!template) return NextResponse.json({ success: false, error: 'Template not found' }, { status: 404 });
    if (template.isDefault) return NextResponse.json({ success: false, error: 'Cannot delete default template' }, { status: 400 });

    const used = (await templateUsers(db, [templateId])).get(templateId)!;
    if (userCount(used) > 0) {
      return NextResponse.json(
        {
          success: false,
          code: 'template_in_use',
          usage: { events: used.events.length, partners: used.partners.length, variants: used.variants, organizations: used.organizations, mirror: used.mirror },
          error: `Template is still used by ${used.events.length} event(s), ${used.partners.length} partner(s), ${used.variants} saved report(s), ${used.organizations} organization(s) and ${used.mirror} V3 record(s)`,
        },
        { status: 409 }
      );
    }

    // WHAT: The template is copied before it is removed; if the copy fails, nothing is deleted.
    // WHY: A mistaken delete turns reports back into the default layout, and the copy is the only way back.
    const user = await getAdminUser();
    await db.collection('report_templates_deleted').insertOne({ template, deletedAt: new Date(), deletedBy: user?.email ?? null });
    await templatesCollection.deleteOne({ _id: new ObjectId(templateId) });
    return NextResponse.json({ success: true, deletedId: templateId });

  } catch (error) {
    console.error('❌ Failed to delete template:', error);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = (req: Request) => withOrgContext(req, getTemplates);
export const POST = (req: Request) => withOrgContext(req, createTemplate, { minRole: 'admin' });
export const PUT = (req: Request) => withOrgContext(req, updateTemplate, { minRole: 'admin' });
export const DELETE = (req: Request) => withOrgContext(req, deleteTemplate, { minRole: 'admin' });
