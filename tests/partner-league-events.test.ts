/** A league partner (same name as its organisation) reports every event of that organisation. */
import { leagueEventsFilter } from '@/lib/partnerEvents';

const orgId = '000000000000000000000001';
const db = (name: string) => ({ collection: () => ({ findOne: async () => ({ name }) }) }) as never;

describe('leagueEventsFilter', () => {
  it('adds the organisation events for the partner that stands for it', async () => {
    const filter = await leagueEventsFilter(db('Example League'), { name: ' example league', organizationId: orgId });
    expect(filter?.organizationId.$in.map(String)).toEqual([orgId, orgId]);
  });

  it('leaves a club of the organisation with its own matches only', async () => {
    expect(await leagueEventsFilter(db('Example League'), { name: 'Example Club', organizationId: orgId })).toBeNull();
    expect(await leagueEventsFilter(db('Example League'), { name: 'Example League' })).toBeNull();
  });
});
