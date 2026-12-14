import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import connectV3 from '@/lib/mongoose-v3';
import V3Activity from '@/lib/models/v3/Activity';
import V3ActivityParticipant from '@/lib/models/v3/ActivityParticipant';
import V3Organization from '@/lib/models/v3/Organization';
import mongoose from 'mongoose';
import { resolveReportVariant, resolveOrganizationReportScope } from '@/lib/reportVariants';
import { isEventDateInPeriod } from '@/lib/reportPeriods';
import { reportApiDenied } from '@/lib/reportAccessIds';
import { withPageAccessGrant } from '@/lib/pageAccess';
import { findPasswordProtectedEventPageIds } from '@/lib/sponsorshipScope';
import { inferEventKind } from '@/lib/sportStructure';

type OrganizationRecord = {
  _id: ObjectId;
  slug?: string;
  metadata?: Record<string, unknown>;
};

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const variantSlug = searchParams.get('variant');

    const db = await getDb();
    const organization = ObjectId.isValid(id)
      ? (await db.collection<OrganizationRecord>('organizations').findOne({ _id: new ObjectId(id) })) ||
        (await db.collection<OrganizationRecord>('organizations').findOne({ slug: id } as any))
      : await db.collection<OrganizationRecord>('organizations').findOne({ slug: id } as any);

    if (organization) {
      // The organization report's page password over _id, slug and the URL id, and the variant,
      // before any event is read (security-embargo issue 7).
      const denied = await reportApiDenied(
        'organization-report',
        Array.from(new Set([organization._id.toString(), organization.slug, id].filter((v): v is string => Boolean(v)))),
        variantSlug
      );
      if (denied) return denied;
      const organizationId = organization._id;
      const resolvedVariant = await resolveReportVariant(db, 'organization', organizationId.toString(), variantSlug);
      const { projects } = await resolveOrganizationReportScope(db, organization, resolvedVariant.variant);
      const filteredProjects = projects.filter((project) =>
        isEventDateInPeriod(project.eventDate, resolvedVariant.period)
      );

      const response = NextResponse.json({
        success: true,
        activities: filteredProjects.map((project) => ({
          _id: project._id.toString(),
          name: project.eventName,
          type: inferEventKind(project) === 'period_report' ? 'period_report' : 'event',
          startDate: project.eventDate,
          metadata: {
            viewSlug: project.viewSlug,
          },
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        })),
      });

      // WHAT: Sponsor-page pass-through for listed password-protected event reports.
      // WHY: Owner decision 820 — every event report listed on a sponsor's report
      //     page opens from there without asking for a password, while keeping its
      //     password on its direct link. Zero passwords are changed or removed.
      if (organization.metadata?.orgType === 'sponsor' && filteredProjects.length > 0) {
        try {
          const protectedPageIds = await findPasswordProtectedEventPageIds(db, filteredProjects);
          if (protectedPageIds.length > 0) {
            await withPageAccessGrant(response, 'event-report', protectedPageIds);
          }
        } catch {
          // Never fail the sponsor report listing if cookie minting is unavailable (e.g. non-request contexts).
        }
      }

      return response;
    }

    await connectV3();
    const v3Organization = ObjectId.isValid(id)
      ? (await V3Organization.findById(id).lean()) ||
        (await V3Organization.findOne({ slug: id }).lean())
      : await V3Organization.findOne({ slug: id }).lean();
    if (!v3Organization) {
      return NextResponse.json({ success: false, error: 'Organization not found' }, { status: 404 });
    }

    const v3OrgId = v3Organization._id.toString();
    const v3Denied = await reportApiDenied(
      'organization-report',
      Array.from(new Set([v3OrgId, typeof v3Organization.slug === 'string' ? v3Organization.slug : '', id].filter(Boolean))),
      variantSlug
    );
    if (v3Denied) return v3Denied;
    const ownedActivities = await V3Activity.find({ organizationId: v3OrgId }).lean();
    const ownedIds = ownedActivities.map((activity) => activity._id.toString());

    const participantRecords = await V3ActivityParticipant.find({
      organizationId: v3OrgId,
      activityId: { $nin: ownedIds.map((activityId) => new mongoose.Types.ObjectId(activityId)) },
    }).select('activityId').lean();

    const participantActivityIds = Array.from(new Set(participantRecords.map((record) => record.activityId.toString())));
    const participantActivities = participantActivityIds.length
      ? await V3Activity.find({
          _id: { $in: participantActivityIds.map((activityId) => new mongoose.Types.ObjectId(activityId)) },
        }).lean()
      : [];

    const allActivities = [...ownedActivities, ...participantActivities].sort((a, b) => {
      const dateA = a.startDate ? new Date(a.startDate).getTime() : 0;
      const dateB = b.startDate ? new Date(b.startDate).getTime() : 0;
      return dateB - dateA;
    });

    return NextResponse.json({
      success: true,
      activities: allActivities.map((activity: any) => ({
        _id: activity._id.toString(),
        name: activity.name,
        type: activity.type || 'event',
        startDate: activity.startDate,
        metadata: {
          ...(activity.metadata || {}),
          viewSlug: activity.metadata?.viewSlug,
        },
        createdAt: activity.createdAt,
        updatedAt: activity.updatedAt,
      })),
    });
  } catch (error) {
    console.error('Failed to fetch organization activities:', error);
    return NextResponse.json({
      success: false,
      // A 4xx the code raised (a missing variant) keeps its message; a 500 never echoes internals.
      error: (error as { status?: number })?.status && (error as { status: number }).status < 500 && error instanceof Error
        ? error.message
        : 'Failed to fetch organization activities',
    }, { status: (error as { status?: number })?.status ?? 500 });
  }
}
