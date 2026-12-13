// lib/reportTemplateUsage.ts
// WHAT: Who uses a report template. Deleting is refused while anything does, and the admin page shows the same users.
// WHY: Reports resolve a template from reportTemplateId on events, partners, saved report variants and organizations. The earlier check read only the
//     V3 mirror and saw nobody for most templates in use, so a template under live reports could be deleted (messmass#596).
// HOW: One query per collection for all the asked templates. Ids are stored both as text and as ObjectId, so both are matched.

import { ObjectId, type Db, type Document } from 'mongodb';

export interface TemplateUsers {
  events: Array<{ _id: string; eventName: string; eventDate: string | null }>;
  partners: Array<{ _id: string; name: string; emoji: string }>;
  variants: number;
  organizations: number;
  /** Records of the V3 mirror, which the earlier check counted. */
  mirror: number;
}

/** Uses that the admin page cannot list by name. */
export const otherUses = (users: TemplateUsers): number => users.variants + users.organizations + users.mirror;
export const userCount = (users: TemplateUsers): number => users.events.length + users.partners.length + otherUses(users);

export async function templateUsers(db: Db, templateIds: string[]): Promise<Map<string, TemplateUsers>> {
  const wanted = [...templateIds, ...templateIds.map((id) => new ObjectId(id))];
  const byId = new Map<string, TemplateUsers>(templateIds.map((id) => [id, { events: [], partners: [], variants: 0, organizations: 0, mirror: 0 }]));

  async function each(collection: string, fields: string[], extra: Document, add: (users: TemplateUsers, doc: Document) => void) {
    const filter = { $or: fields.map((field) => ({ [field]: { $in: wanted } })) };
    const projection = { ...extra, ...Object.fromEntries(fields.map((field) => [field, 1])) };
    for (const doc of await db.collection(collection).find(filter, { projection }).toArray()) {
      // one document counts once per template, whichever of its fields name it
      const ids = new Set(fields.map((field) => String(field.split('.').reduce<unknown>((value, key) => (value as Document | undefined)?.[key], doc))));
      for (const id of ids) {
        const users = byId.get(id);
        if (users) add(users, doc);
      }
    }
  }

  const mirrorFields = ['metadata.reportTemplateId', 'metadata.originalData.reportTemplateId'];
  await Promise.all([
    each('projects', ['reportTemplateId'], { eventName: 1, eventDate: 1 }, (users, doc) =>
      users.events.push({ _id: String(doc._id), eventName: String(doc.eventName ?? ''), eventDate: doc.eventDate ? String(doc.eventDate) : null })
    ),
    each('partners', ['reportTemplateId'], { name: 1, emoji: 1 }, (users, doc) =>
      users.partners.push({ _id: String(doc._id), name: String(doc.name ?? ''), emoji: String(doc.emoji || '🎯') })
    ),
    each('report_variants', ['reportTemplateId'], {}, (users) => (users.variants += 1)),
    each('organizations', ['metadata.reportTemplateId'], {}, (users) => (users.organizations += 1)),
    each('v3_activities', mirrorFields, {}, (users) => (users.mirror += 1)),
    each('v3_entities', mirrorFields, {}, (users) => (users.mirror += 1)),
  ]);
  return byId;
}

/** The report templates that list a data block. A block still in a template is not deleted (audit RE-014, owner rule: never delete without consent). */
export async function templatesUsingBlock(db: Db, blockId: string): Promise<Array<{ _id: string; name: string }>> {
  const wanted: Array<string | ObjectId> = [blockId];
  if (ObjectId.isValid(blockId)) wanted.push(new ObjectId(blockId));
  const rows = await db.collection('report_templates').find({ 'dataBlocks.blockId': { $in: wanted } }, { projection: { name: 1 } }).toArray();
  return rows.map((row) => ({ _id: String(row._id), name: String(row.name ?? '') }));
}
