import { ObjectId } from 'mongodb';
import { buildProjectUpdate } from '@/lib/projectUpdate';

const club = '000000000000000000000001';
const league = new ObjectId('000000000000000000000002');
const stored = { partner1: league, partner1Id: league, stats: { female: 2, male: 3 }, competition: { tierLevel: 1, division: 'women' } };

describe('saving an event setup', () => {
  it('writes only what the request names and leaves the numbers alone', () => {
    const op = buildProjectUpdate(stored, { eventName: 'A - B', projectId: 'x', styleIdEnhanced: 'y' });
    expect(Object.keys(op.$set).sort()).toEqual(['eventName', 'updatedAt']);
    expect(op).not.toHaveProperty('$unset');
  });

  it('keeps ids as ids, moves the older club copy along and stores the style where reports read it', () => {
    const op = buildProjectUpdate(stored, { partner1Id: club, partner2Id: null, reportTemplateId: club, styleId: club, competition: { division: 'men' } });
    expect(op.$set.partner1Id).toEqual(new ObjectId(club));
    expect(op.$set.partner1).toEqual(new ObjectId(club));
    expect(op.$set.reportTemplateId).toEqual(new ObjectId(club));
    expect(op.$set.styleIdEnhanced).toBe(club);
    expect(op.$set.competition).toEqual({ tierLevel: 1, division: 'men' });
    expect(op.$unset).toEqual({ partner2Id: '' });
  });
});
