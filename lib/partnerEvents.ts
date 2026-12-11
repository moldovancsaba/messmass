// WHAT: The extra events of a partner that stands for a league or competition.
// WHY: Such a partner carries its organisation's name and is not a team in its matches: its events are the ones filed
//      under that organisation, whether or not any of them also names it as a team.
import { ObjectId, type Db } from 'mongodb';

const plain = (value: unknown) => String(value ?? '').trim().toLowerCase();

/** A filter for the organisation's events, or null for an ordinary partner (a club, a sponsor). */
export async function leagueEventsFilter(db: Db, partner: { name?: unknown; organizationId?: unknown }) {
  const id = String(partner.organizationId ?? '');
  if (!ObjectId.isValid(id)) return null;
  const org = await db.collection('organizations').findOne({ _id: new ObjectId(id) }, { projection: { name: 1 } });
  if (!plain(org?.name) || plain(org?.name) !== plain(partner.name)) return null;
  return { organizationId: { $in: [new ObjectId(id), id] } };
}
