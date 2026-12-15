// lib/layoutStudio.ts
// WHAT: Single unified configuration engine for Messmass's Layout Studio:
//     1) One universal Editor Input Layout (Clicker & Manual sections, Open vs
//        Collapsed less-used tier, auto-placement of any newly added variable,
//        and real cross-event fill-rate usage stats).
//     2) One unified Classic + AI Report Layout (drag-and-drop blocks with
//        auto-hide-when-empty and inline KYC Grouping Preset selection).
//     3) 1-Click Quick-Create Metric slug generation & validation.

import type { Db } from 'mongodb';
import { isWritableEventStatKey } from './eventSaveRules';

export interface EditorLayoutSection {
  id: string;
  title: string;
  description: string;
  collapsedByDefault: boolean;
  autoAppendUnplaced?: boolean;
  variables: string[];
}

export interface EditorLayoutConfig {
  sections: EditorLayoutSection[];
  hiddenVariables: string[];
  updatedAt?: string;
}

export type UnifiedReportBlockKind = 'classic' | 'ai';
export type UnifiedReportChartType = 'kpi' | 'bar' | 'pie' | 'table' | 'brand_safety' | 'kyc_group';

export interface UnifiedReportBlock {
  id: string;
  kind: UnifiedReportBlockKind;
  title: string;
  description?: string;
  chartType: UnifiedReportChartType;
  width: 'half' | 'full';
  variables: string[];
  kycGroupingPresetId?: string;
  autoHideWhenEmpty: boolean;
  enabled: boolean;
}

export interface ReportLayoutConfig {
  blocks: UnifiedReportBlock[];
  updatedAt?: string;
}

export interface VariableUsageStat {
  filledEvents: number;
  totalEvents: number;
  fillRatePct: number;
}

export const LAYOUT_STUDIO_COLLECTION = 'layout_studio_config';

export const DEFAULT_EDITOR_LAYOUT: EditorLayoutConfig = {
  sections: [
    {
      id: 'core_demographics',
      title: 'Demographics (Gender & Age)',
      description: 'Primary audience split — can be filled automatically via Use AI Data.',
      collapsedByDefault: false,
      variables: ['female', 'male', 'genAlpha', 'genYZ', 'genX', 'boomer'],
    },
    {
      id: 'core_merchandise',
      title: 'Merchandise',
      description: 'Club & sponsor gear worn by fans — can be filled via Use AI Data.',
      collapsedByDefault: false,
      variables: ['merched', 'jersey', 'scarf', 'flags', 'baseballCap', 'other'],
    },
    {
      id: 'core_photos_location',
      title: 'Photos & Location',
      description: 'Photo sources, approvals, and indoor/outdoor/stadium scene counts.',
      collapsedByDefault: false,
      variables: ['remoteImages', 'hostessImages', 'selfies', 'approvedImages', 'rejectedImages', 'stadium', 'outdoor', 'indoor'],
    },
    {
      id: 'event_attendance',
      title: 'Event, Attendance & Match',
      description: 'Official match attendance, venue capacity, and score — can be enriched automatically.',
      collapsedByDefault: false,
      variables: ['eventAttendees', 'stadiumCapacity', 'eventTicketPurchases', 'eventResultHome', 'eventResultVisitor'],
    },
    {
      id: 'digital_qr',
      title: 'Digital, QR & Social',
      description: 'QR scans and short-link hits (auto-synced from Camera/Bitly) plus social visits.',
      collapsedByDefault: false,
      variables: [
        'visitQrCode', 'visitShortUrl', 'qrscanAndroid', 'qrscanIphone',
        'visitWeb', 'visitFacebook', 'visitInstagram', 'visitYoutube', 'visitTiktok', 'visitX',
      ],
    },
    {
      id: 'more_metrics',
      title: 'More & Less-Used Metrics',
      description: 'Collapsed by default to keep the clicker focused. Newly created variables appear here automatically.',
      collapsedByDefault: true,
      autoAppendUnplaced: true,
      variables: ['jerseyPrice', 'scarfPrice', 'flagsPrice', 'capPrice', 'otherPrice'],
    },
  ],
  hiddenVariables: [],
};

export const DEFAULT_REPORT_LAYOUT: ReportLayoutConfig = {
  blocks: [
    {
      id: 'blk_attendance_kpi',
      kind: 'classic',
      title: 'Event Attendance & Capacity',
      chartType: 'kpi',
      width: 'full',
      variables: ['eventAttendees', 'stadiumCapacity', 'eventTicketPurchases'],
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_gender_split',
      kind: 'classic',
      title: 'Gender Distribution',
      chartType: 'pie',
      width: 'half',
      variables: ['female', 'male'],
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_age_classic',
      kind: 'classic',
      title: 'Age Groups (Classic)',
      chartType: 'bar',
      width: 'half',
      variables: ['genAlpha', 'genYZ', 'genX', 'boomer'],
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_ai_sponsor_age',
      kind: 'ai',
      title: 'Sponsor Age Brackets (AI)',
      description: 'Computed dynamically from observed integer ages using the selected KYC grouping preset.',
      chartType: 'kyc_group',
      width: 'half',
      variables: [],
      kycGroupingPresetId: 'age_sponsor_iab',
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_ai_emotion_valence',
      kind: 'ai',
      title: 'Fan Sentiment / Valence (AI)',
      description: 'Positive vs Neutral vs Negative emotional readout.',
      chartType: 'kyc_group',
      width: 'half',
      variables: [],
      kycGroupingPresetId: 'emotion_valence_3',
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_merchandise',
      kind: 'classic',
      title: 'Merchandise Breakdown',
      chartType: 'bar',
      width: 'half',
      variables: ['merched', 'jersey', 'scarf', 'flags', 'baseballCap', 'other'],
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_digital_qr',
      kind: 'classic',
      title: 'QR Scans & Digital Reach',
      chartType: 'bar',
      width: 'half',
      variables: ['visitQrCode', 'visitShortUrl', 'visitWeb', 'visitFacebook', 'visitInstagram'],
      autoHideWhenEmpty: true,
      enabled: true,
    },
    {
      id: 'blk_ai_brand_safety',
      kind: 'ai',
      title: 'Brand & Club Reputation Protection',
      description: 'Published safety rate, intercepted threats, and per-brand/club protection shield across Approved/All/Rejected cohorts.',
      chartType: 'brand_safety',
      width: 'full',
      variables: [],
      autoHideWhenEmpty: true,
      enabled: true,
    },
  ],
};

/**
 * Convert a human label like "VIP Lounge Guests" into a clean camelCase key ("vipLoungeGuests").
 */
export function slugifyMetricName(label: string): string {
  const words = label
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  const [first, ...rest] = words;
  const candidate =
    first.toLowerCase() +
    rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
  return /^[0-9]/.test(candidate) ? `metric${candidate}` : candidate;
}

/**
 * Compute real fill-rate (%) across all events for every stat key in `projects.stats`.
 */
export async function computeVariableUsageStats(db: Db): Promise<Record<string, VariableUsageStat>> {
  const docs = await db
    .collection('projects')
    .find({}, { projection: { stats: 1 } })
    .toArray();
  const totalEvents = docs.length;
  const filledCounts = new Map<string, number>();

  for (const doc of docs) {
    const stats = doc.stats && typeof doc.stats === 'object' ? (doc.stats as Record<string, unknown>) : {};
    for (const [key, val] of Object.entries(stats)) {
      const hasValue =
        (typeof val === 'number' && Number.isFinite(val) && val > 0) ||
        (typeof val === 'string' && val.trim().length > 0 && val.trim() !== '0');
      if (hasValue) {
        filledCounts.set(key, (filledCounts.get(key) || 0) + 1);
      }
    }
  }

  const out: Record<string, VariableUsageStat> = {};
  for (const [key, filledEvents] of filledCounts.entries()) {
    out[key] = {
      filledEvents,
      totalEvents,
      fillRatePct: totalEvents > 0 ? Math.round((filledEvents / totalEvents) * 1000) / 10 : 0,
    };
  }
  return out;
}

/**
 * Merge any unplaced editable variables from `variables_metadata` into the
 * `autoAppendUnplaced` section (or the last section), sorted by fill rate desc.
 */
export function mergeUnplacedVariablesIntoLayout(
  layout: EditorLayoutConfig,
  allEditableVarNames: readonly string[],
  usageByVar: Record<string, VariableUsageStat>,
): EditorLayoutConfig {
  const placed = new Set<string>(layout.hiddenVariables || []);
  for (const sec of layout.sections) {
    for (const v of sec.variables) placed.add(v);
  }

  const unplaced = allEditableVarNames
    .filter((name) => {
      if (placed.has(name)) return false;
      if (name.startsWith('fanmass') || name.startsWith('camera_') || name.startsWith('reportText') || name.startsWith('reportImage')) {
        return false;
      }
      return isWritableEventStatKey(name);
    })
    .sort((a, b) => {
      const fa = usageByVar[a]?.fillRatePct ?? 0;
      const fb = usageByVar[b]?.fillRatePct ?? 0;
      return fb - fa || a.localeCompare(b);
    });

  if (unplaced.length === 0 || layout.sections.length === 0) return layout;

  const targetIdx = layout.sections.findIndex((s) => s.autoAppendUnplaced);
  const idx = targetIdx >= 0 ? targetIdx : layout.sections.length - 1;
  return {
    ...layout,
    sections: layout.sections.map((s, i) =>
      i === idx ? { ...s, variables: [...s.variables, ...unplaced] } : s,
    ),
  };
}

export function validateEditorLayoutConfig(raw: unknown): { ok: true; value: EditorLayoutConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'editorLayout must be an object.' };
  }
  const doc = raw as Record<string, unknown>;
  if (!Array.isArray(doc.sections) || doc.sections.length === 0) {
    return { ok: false, error: 'editorLayout must contain at least one section.' };
  }
  const sections: EditorLayoutSection[] = [];
  const seenIds = new Set<string>();
  for (const rawSec of doc.sections) {
    if (!rawSec || typeof rawSec !== 'object' || Array.isArray(rawSec)) {
      return { ok: false, error: 'Each section must be an object.' };
    }
    const s = rawSec as Record<string, unknown>;
    const id = typeof s.id === 'string' ? s.id.trim() : '';
    const title = typeof s.title === 'string' ? s.title.trim() : '';
    if (!id || seenIds.has(id)) return { ok: false, error: `Invalid or duplicate section id "${id}".` };
    if (!title) return { ok: false, error: `Section "${id}" requires a title.` };
    seenIds.add(id);
    const variables = Array.isArray(s.variables)
      ? [...new Set(s.variables.filter((v): v is string => typeof v === 'string' && isWritableEventStatKey(v)))]
      : [];
    sections.push({
      id,
      title,
      description: typeof s.description === 'string' ? s.description.trim() : '',
      collapsedByDefault: Boolean(s.collapsedByDefault),
      ...(s.autoAppendUnplaced ? { autoAppendUnplaced: true } : {}),
      variables,
    });
  }
  const hiddenVariables = Array.isArray(doc.hiddenVariables)
    ? [...new Set(doc.hiddenVariables.filter((v): v is string => typeof v === 'string' && isWritableEventStatKey(v)))]
    : [];
  return { ok: true, value: { sections, hiddenVariables } };
}

export function validateReportLayoutConfig(raw: unknown): { ok: true; value: ReportLayoutConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'reportLayout must be an object.' };
  }
  const doc = raw as Record<string, unknown>;
  if (!Array.isArray(doc.blocks)) {
    return { ok: false, error: 'reportLayout.blocks must be an array.' };
  }
  const blocks: UnifiedReportBlock[] = [];
  const seenIds = new Set<string>();
  const validCharts = new Set<UnifiedReportChartType>(['kpi', 'bar', 'pie', 'table', 'brand_safety', 'kyc_group']);
  for (const rawBlk of doc.blocks) {
    if (!rawBlk || typeof rawBlk !== 'object' || Array.isArray(rawBlk)) {
      return { ok: false, error: 'Each report block must be an object.' };
    }
    const b = rawBlk as Record<string, unknown>;
    const id = typeof b.id === 'string' ? b.id.trim() : '';
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (!id || seenIds.has(id)) return { ok: false, error: `Invalid or duplicate block id "${id}".` };
    if (!title) return { ok: false, error: `Block "${id}" requires a title.` };
    seenIds.add(id);
    const chartType = validCharts.has(b.chartType as UnifiedReportChartType)
      ? (b.chartType as UnifiedReportChartType)
      : 'bar';
    blocks.push({
      id,
      kind: b.kind === 'ai' ? 'ai' : 'classic',
      title,
      ...(typeof b.description === 'string' && b.description.trim() ? { description: b.description.trim() } : {}),
      chartType,
      width: b.width === 'full' ? 'full' : 'half',
      variables: Array.isArray(b.variables)
        ? [...new Set(b.variables.filter((v): v is string => typeof v === 'string' && isWritableEventStatKey(v)))]
        : [],
      ...(typeof b.kycGroupingPresetId === 'string' && b.kycGroupingPresetId.trim()
        ? { kycGroupingPresetId: b.kycGroupingPresetId.trim() }
        : {}),
      autoHideWhenEmpty: b.autoHideWhenEmpty !== false,
      enabled: b.enabled !== false,
    });
  }
  return { ok: true, value: { blocks } };
}

export async function loadLayoutStudioConfig(db: Db): Promise<{
  editorLayout: EditorLayoutConfig;
  reportLayout: ReportLayoutConfig;
}> {
  let editorLayout: EditorLayoutConfig = {
    sections: DEFAULT_EDITOR_LAYOUT.sections.map((s) => ({ ...s, variables: [...s.variables] })),
    hiddenVariables: [...DEFAULT_EDITOR_LAYOUT.hiddenVariables],
  };
  let reportLayout: ReportLayoutConfig = {
    blocks: DEFAULT_REPORT_LAYOUT.blocks.map((b) => ({ ...b, variables: [...b.variables] })),
  };

  try {
    const doc = await db.collection(LAYOUT_STUDIO_COLLECTION).findOne({ _id: 'default' as never });
    if (doc) {
      const parsedEditor = validateEditorLayoutConfig((doc as Record<string, unknown>).editorLayout);
      if (parsedEditor.ok) editorLayout = parsedEditor.value;
      const parsedReport = validateReportLayoutConfig((doc as Record<string, unknown>).reportLayout);
      if (parsedReport.ok) reportLayout = parsedReport.value;
    }
  } catch {
    // Safe fallback to defaults
  }

  return { editorLayout, reportLayout };
}
