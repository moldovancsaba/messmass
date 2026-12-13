// lib/partnerUsage.ts
// WHAT: How many events use a partner (a club or sponsor) as a team, a host or the event's own partner.
// WHY: Deleting a partner that events use leaves those events without a name, logo and style, and their reports without a team (audit ledger,
//     owner answer 785: the app refuses). Ids are stored both as text and as ObjectId, so both are matched.
import { ObjectId, type Db } from 'mongodb';

const EVENT_PARTNER_FIELDS = ['partner1', 'partner2', 'partner1Id', 'partner2Id', 'partnerId'];

export async function partnerEventCount(db: Db, partnerId: string): Promise<number> {
  const wanted: Array<string | ObjectId> = [partnerId];
  if (ObjectId.isValid(partnerId)) wanted.push(new ObjectId(partnerId));
  return db.collection('projects').countDocuments({ $or: EVENT_PARTNER_FIELDS.map((field) => ({ [field]: { $in: wanted } })) });
}
