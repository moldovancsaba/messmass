import { NextRequest, NextResponse } from 'next/server';
import { ObjectId, type UpdateFilter } from 'mongodb';
import { getDb } from '@/lib/db';
import connectV3 from '@/lib/mongoose-v3';
import V3Organization from '@/lib/models/v3/Organization';
import { resolveReportVariant, listReportVariants, updateReportVariant, type ReportVariant } from '@/lib/reportVariants';
import { getAdminUser } from '@/lib/auth';
import { accountMayWriteOrganization, isAdminRole, statsWholeRefused } from '@/lib/apiGuards';
import {
  applyStatsFieldChanges,
  parseStatsFieldChanges,
  statsUpdateOperators,
  wholeStatsAsFieldChanges,
  type StatsFieldChanges,
} from '@/lib/statsFieldChanges';
import { hasPageAccess, isPageProtected } from '@/lib/pageAccess';

// WHAT: Who may open and save this editor: an administrator, an account of this
//     organization, or a current grant for the editor's password. The page mints
//     its grant under `<id>` or `<id>::variant=<v>` (app/organization-edit/[id]/page.tsx,
//     pageType 'organization-edit'); both are checked when a variant is asked for.
// WHY: An organization is also found by its public report slug, so knowing the
//     address proves nothing: without a password only a signed-in account may
//     write (the rule partners have, requirePartnerWriteAccess).
async function requireOrgEditAccess(id: string, request: NextRequest): Promise<NextResponse | null> {
  if (accountMayWriteOrganization(await getAdminUser(), id)) return null;

  const variant = new URL(request.url).searchParams.get('variant');
  const keys = variant ? [id, `${id}::variant=${variant}`] : [id];
  let anyProtected = false;
  for (const key of keys) {
    if (!(await isPageProtected('organization-edit', key))) continue;
    anyProtected = true;
    if (await hasPageAccess('organization-edit', key)) return null;
  }

  return NextResponse.json(
    anyProtected
      ? { success: false, error: 'This page is password protected.', code: 'PAGE_PASSWORD_REQUIRED', organizationId: id }
      : { success: false, error: 'Sign in to messmass to edit this report.', code: 'SIGN_IN_REQUIRED', organizationId: id },
    { status: 401 }
  );
}

export const dynamic = 'force-dynamic';

type OrganizationMetadata = {
  emoji?: string;
  showEmoji?: boolean;
  logoUrl?: string;
  stats?: Record<string, string | undefined>;
  reportId?: string;
  reportTemplateId?: string;
  styleId?: string;
  clickerSetId?: string;
  showMembersList?: boolean;
  showMembersListTitle?: boolean;
  showMembersListDetails?: boolean;
  showEventsList?: boolean;
  showEventsListTitle?: boolean;
  showEventsListDetails?: boolean;
  [key: string]: unknown;
};

type OrganizationRecord = {
  _id: ObjectId;
  name: string;
  slug: string;
  status?: 'active' | 'inactive';
  metadata?: OrganizationMetadata;
  createdAt?: string;
  updatedAt?: string;
};

function normalizeOrganization(organization: OrganizationRecord) {
  const metadata = organization.metadata || {};

  return {
    _id: organization._id.toString(),
    name: organization.name,
    slug: organization.slug,
    status: organization.status || 'active',
    metadata: {
      ...metadata,
      showEmoji: metadata.showEmoji !== false,
      showMembersList: metadata.showMembersList !== false,
      showMembersListTitle: metadata.showMembersListTitle !== false,
      showMembersListDetails: metadata.showMembersListDetails !== false,
      showEventsList: metadata.showEventsList !== false,
      showEventsListTitle: metadata.showEventsListTitle !== false,
      showEventsListDetails: metadata.showEventsListDetails !== false,
      stats: metadata.stats || {},
    },
    createdAt: organization.createdAt || new Date().toISOString(),
    updatedAt: organization.updatedAt || new Date().toISOString(),
  };
}

function normalizeV3Organization(organization: any) {
  const metadata = organization.metadata || {};

  return {
    _id: organization._id.toString(),
    name: organization.name,
    slug: organization.slug,
    status: organization.status || 'active',
    metadata: {
      ...metadata,
      showEmoji: metadata.showEmoji !== false,
      showMembersList: metadata.showMembersList !== false,
      showMembersListTitle: metadata.showMembersListTitle !== false,
      showMembersListDetails: metadata.showMembersListDetails !== false,
      showEventsList: metadata.showEventsList !== false,
      showEventsListTitle: metadata.showEventsListTitle !== false,
      showEventsListDetails: metadata.showEventsListDetails !== false,
      stats: metadata.stats || {},
    },
    createdAt: organization.createdAt instanceof Date ? organization.createdAt.toISOString() : organization.createdAt || new Date().toISOString(),
    updatedAt: organization.updatedAt instanceof Date ? organization.updatedAt.toISOString() : organization.updatedAt || new Date().toISOString(),
  };
}

// The editor's own settings. Anything else in a body is left as stored.
const TEXT_SETTINGS = ['emoji', 'logoUrl', 'styleId', 'reportTemplateId', 'clickerSetId'] as const;
const SWITCH_SETTINGS = [
  'showEmoji',
  'showMembersList',
  'showMembersListTitle',
  'showMembersListDetails',
  'showEventsList',
  'showEventsListTitle',
  'showEventsListDetails',
] as const;

// WHAT: The settings a save names: a value to store, or null to clear it.
// WHY: Each is written on its own, so a save never puts back a setting or a
//     text someone else changed after this editor was opened.
function settingsOf(metadata: Record<string, unknown>): Record<string, string | boolean | null> {
  const settings: Record<string, string | boolean | null> = {};
  for (const key of TEXT_SETTINGS) {
    if (metadata[key] !== undefined) settings[key] = metadata[key] ? String(metadata[key]) : null;
  }
  for (const key of SWITCH_SETTINGS) {
    if (typeof metadata[key] === 'boolean') settings[key] = metadata[key] as boolean;
  }
  return settings;
}

// The $set/$unset of a save on the organization itself. `reportId` is the older name of `reportTemplateId`.
function metadataOperators(
  current: OrganizationMetadata | undefined,
  settings: Record<string, string | boolean | null>,
  statsChanges: StatsFieldChanges | null
) {
  const next = 'reportTemplateId' in settings ? { ...settings, reportId: settings.reportTemplateId } : settings;
  const set: Record<string, unknown> = {};
  const unset: Record<string, ''> = {};
  for (const [key, value] of Object.entries(next)) {
    if (value === null) unset[`metadata.${key}`] = '';
    else set[`metadata.${key}`] = value;
  }
  if (statsChanges) {
    const stats = statsUpdateOperators(
      'metadata.stats',
      current?.stats,
      applyStatsFieldChanges(current?.stats, statsChanges),
      statsChanges.removed
    );
    Object.assign(set, stats.set);
    Object.assign(unset, stats.unset);
  }
  return { set, unset };
}

// What the editor of a variant shows: the variant's own value, else the organization's. Its texts and images are its own only.
function variantMetadata(variant: ReportVariant, base: ReturnType<typeof normalizeOrganization>['metadata']) {
  const reportTemplateId = variant.reportTemplateId ?? base.reportTemplateId ?? base.reportId;
  return {
    stats: variant.statsOverrides || {},
    emoji: variant.emoji ?? base.emoji,
    logoUrl: variant.logoUrl ?? base.logoUrl,
    styleId: variant.styleId ?? base.styleId,
    reportTemplateId,
    reportId: reportTemplateId,
    showEmoji: variant.showEmoji ?? base.showEmoji,
    showMembersList: variant.showMembersList ?? base.showMembersList,
    showMembersListTitle: variant.showMembersListTitle ?? base.showMembersListTitle,
    showMembersListDetails: variant.showMembersListDetails ?? base.showMembersListDetails,
    showEventsList: variant.showEventsList ?? base.showEventsList,
    showEventsListTitle: variant.showEventsListTitle ?? base.showEventsListTitle,
    showEventsListDetails: variant.showEventsListDetails ?? base.showEventsListDetails,
  };
}

// Older shared links used the public slug. Resolve it before checking grants
// so reads, writes and variant passwords always use the same organization key.
async function editorId(value: string): Promise<string | undefined> {
  if (ObjectId.isValid(value)) return new ObjectId(value).toHexString();
  const db = await getDb();
  const match = await db.collection('organizations').findOne({ slug: value }, { projection: { _id: 1 } });
  return match?._id.toHexString();
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = await editorId((await params).id);
    const variantSlug = new URL(request.url).searchParams.get('variant');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Invalid organization id' }, { status: 400 });
    }

    // SECURITY (messmass#386): see requireOrgEditAccess.
    const __denied = await requireOrgEditAccess(id, request);
    if (__denied) return __denied;

    const db = await getDb();
    const organization = await db.collection<OrganizationRecord>('organizations').findOne({ _id: new ObjectId(id) });

    if (organization) {
      if (variantSlug && variantSlug !== 'default') {
        const resolvedVariant = await resolveReportVariant(db, 'organization', id, variantSlug);
        const normalized = normalizeOrganization(organization);
        return NextResponse.json({
          success: true,
          organization: {
            ...normalized,
            metadata: {
              ...normalized.metadata,
              ...variantMetadata(resolvedVariant.variant, normalized.metadata),
            },
            reportVariant: resolvedVariant.variant,
          },
        });
      }

      return NextResponse.json({
        success: true,
        organization: normalizeOrganization(organization),
      });
    }

    await connectV3();
    const isObjectId = ObjectId.isValid(id);
    const v3Organization = isObjectId
      ? (await V3Organization.findById(id).lean()) ||
        (await V3Organization.findOne({ slug: id }).lean())
      : await V3Organization.findOne({ slug: id }).lean();
    if (!v3Organization) {
      return NextResponse.json({ success: false, error: 'Organization not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      organization: normalizeV3Organization(v3Organization),
    });
  } catch (error) {
    console.error('Failed to fetch organization for editing:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch organization for editing',
      },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = await editorId((await params).id);
    const variantSlug = new URL(request.url).searchParams.get('variant');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Invalid organization id' }, { status: 400 });
    }

    // SECURITY (messmass#386): same rule as GET.
    const __denied = await requireOrgEditAccess(id, request);
    if (__denied) return __denied;

    const body = (await request.json().catch(() => null)) as {
      metadata?: Record<string, unknown>;
    } | null;

    const sent = body?.metadata;
    if (!sent || typeof sent !== 'object' || Array.isArray(sent)) {
      return NextResponse.json({ success: false, error: 'metadata is required' }, { status: 400 });
    }
    // A whole `stats` comes from a tab opened before value-by-value saving: an
    // administrator's is written value by value, anyone else is told to reload.
    if (sent.stats !== undefined && !isAdminRole((await getAdminUser())?.role)) return statsWholeRefused();
    const parsed = sent.stats !== undefined ? wholeStatsAsFieldChanges(sent.stats) : parseStatsFieldChanges(sent);
    if (!parsed.ok) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }
    const statsChanges = parsed.value;
    const settings = settingsOf(sent);

    const db = await getDb();
    const collection = db.collection<OrganizationRecord>('organizations');
    const organization = await collection.findOne({ _id: new ObjectId(id) });

    if (organization) {
      if (variantSlug && variantSlug !== 'default') {
        const { variants } = await listReportVariants(db, 'organization', id);
        const targetVariant = variants.find((variant) => variant.slug === variantSlug || variant._id === variantSlug);
        if (!targetVariant || targetVariant._id.startsWith('virtual-default:')) {
          return NextResponse.json({ success: false, error: 'Report variant not found' }, { status: 404 });
        }

        // A variant has no clicker set of its own.
        const { clickerSetId: _clickerSetId, ...variantSettings } = settings;
        const variant = await updateReportVariant(db, targetVariant._id, variantSettings, {
          statsOverridesChanges: statsChanges,
        });
        if (!variant) throw new Error('Report variant could not be saved');

        const normalized = normalizeOrganization(organization);
        return NextResponse.json({
          success: true,
          organization: {
            ...normalized,
            metadata: {
              ...normalized.metadata,
              ...variantMetadata(variant, normalized.metadata),
            },
            reportVariant: variant,
          },
        });
      }

      const { set, unset } = metadataOperators(organization.metadata, settings, statsChanges);
      await collection.updateOne(
        { _id: organization._id },
        {
          $set: { ...set, updatedAt: new Date().toISOString() },
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        } as UpdateFilter<OrganizationRecord>
      );

      const updatedOrganization = await collection.findOne({ _id: organization._id });
      if (!updatedOrganization) {
        throw new Error('Updated organization could not be loaded');
      }

      return NextResponse.json({
        success: true,
        organization: normalizeOrganization(updatedOrganization),
      });
    }

    await connectV3();
    const isObjectId = ObjectId.isValid(id);
    const v3Organization = isObjectId
      ? (await V3Organization.findById(id).lean()) ||
        (await V3Organization.findOne({ slug: id }).lean())
      : await V3Organization.findOne({ slug: id }).lean();
    if (!v3Organization) {
      return NextResponse.json({ success: false, error: 'Organization not found' }, { status: 404 });
    }

    const { set, unset } = metadataOperators(v3Organization.metadata, settings, statsChanges);
    const updatedOrganization = await V3Organization.findByIdAndUpdate(
      v3Organization._id,
      {
        $set: { ...set, updatedAt: new Date() },
        ...(Object.keys(unset).length ? { $unset: unset } : {}),
      },
      { new: true }
    ).lean();
    if (!updatedOrganization) {
      throw new Error('Updated organization could not be loaded');
    }

    return NextResponse.json({
      success: true,
      organization: normalizeV3Organization(updatedOrganization),
    });
  } catch (error) {
    console.error('Failed to save organization for editing:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to save organization for editing',
      },
      { status: 500 }
    );
  }
}
