import { ObjectId } from 'mongodb';
import { addDerivedMetrics } from '@/lib/projectStatsUtils';

/**
 * The write for PUT /api/projects/[id]: only the fields the request names, each stored as the rest of the app stores it.
 * Anything not listed here is ignored, and stored numbers are touched only when the request sends `stats`.
 */
const PLAIN = ['eventName', 'eventDate', 'location', 'description', 'viewSlug', 'editSlug', 'hashtags', 'categorizedHashtags', 'organizationIds', 'roles', 'eventKind', 'shareAiReport'] as const;

const isEmpty = (v: unknown) => v === null || v === '' || v === 'null' || v === 'none';

export function buildProjectUpdate(existing: Record<string, any>, body: Record<string, any>) {
  const $set: Record<string, any> = { updatedAt: new Date() };
  const $unset: Record<string, ''> = {};
  const unset = (...keys: string[]) => keys.forEach((key) => { $unset[key] = ''; });

  for (const key of PLAIN) if (body[key] !== undefined) $set[key] = body[key];

  if (body.stats && typeof body.stats === 'object') $set.stats = addDerivedMetrics({ ...existing.stats, ...body.stats });
  // merged, so a form that has no field for the tier level keeps it
  if (body.competition && typeof body.competition === 'object') $set.competition = { ...existing.competition, ...body.competition };

  if (body.competitionType !== undefined) {
    if (isEmpty(body.competitionType)) unset('competitionType');
    else if (typeof body.competitionType === 'string') $set.competitionType = body.competitionType.trim();
  }

  if (body.competitionId !== undefined) {
    if (isEmpty(body.competitionId)) unset('competitionId');
    else if (ObjectId.isValid(String(body.competitionId))) $set.competitionId = new ObjectId(String(body.competitionId));
  }

  if (body.organizationId !== undefined) {
    if (isEmpty(body.organizationId)) unset('organizationId', 'federationOrganizationId');
    else if (ObjectId.isValid(String(body.organizationId))) $set.organizationId = new ObjectId(String(body.organizationId));
  }

  // the club references, and their older copies where an event has them
  for (const side of ['partner1', 'partner2']) {
    const value = body[`${side}Id`];
    if (value === undefined) continue;
    const copy = existing[side] !== undefined ? [side] : [];
    if (isEmpty(value)) unset(`${side}Id`, ...copy);
    else if (ObjectId.isValid(String(value))) for (const key of [`${side}Id`, ...copy]) $set[key] = new ObjectId(String(value));
  }

  // reports read styleIdEnhanced before the older styleId
  if (body.styleId !== undefined) {
    if (isEmpty(body.styleId)) unset('styleIdEnhanced', 'styleId');
    else $set.styleIdEnhanced = String(body.styleId);
  }

  if (body.clickerSetId !== undefined) {
    if (isEmpty(body.clickerSetId)) unset('clickerSetId');
    else if (typeof body.clickerSetId === 'string' && ObjectId.isValid(body.clickerSetId)) {
      $set.clickerSetId = new ObjectId(body.clickerSetId);
    }
  }

  if (body.reportTemplateId !== undefined) {
    if (isEmpty(body.reportTemplateId)) unset('reportTemplateId');
    else if (ObjectId.isValid(String(body.reportTemplateId))) $set.reportTemplateId = new ObjectId(String(body.reportTemplateId));
  }

  return Object.keys($unset).length > 0 ? { $set, $unset } : { $set };
}
