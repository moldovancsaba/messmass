import { ObjectId } from 'mongodb';
import {
  deriveEditionSeason,
  resolveCompetitionReportScope,
} from '@/lib/competitionReport';
import { stripRetiredZeroFields } from '@/lib/figureRegister';

describe('Step 7 & 8: Competition/Edition reports and legacy/v3 write retirement', () => {
  it('derives edition seasons from explicit competition.season or European Aug-Jul sports calendar', () => {
    expect(deriveEditionSeason({ competition: { season: '2025/2026' }, eventDate: '2025-10-01' })).toBe('2025/2026');
    expect(deriveEditionSeason({ eventDate: '2025-09-15' })).toBe('2025/2026');
    expect(deriveEditionSeason({ eventDate: '2026-03-10' })).toBe('2025/2026');
    expect(deriveEditionSeason({ eventDate: '2025-05-20' })).toBe('2024/2025');
  });

  it('resolves competition events, excludes merged duplicates & period reports, and filters by edition', async () => {
    const compId = new ObjectId();
    const events = [
      {
        _id: new ObjectId(),
        eventName: 'Match 2025/26',
        eventDate: '2025-11-10',
        competitionId: compId,
        stats: { female: 40, male: 60 },
      },
      {
        _id: new ObjectId(),
        eventName: 'Match 2024/25',
        eventDate: '2025-04-12',
        competitionId: compId,
        stats: { female: 10, male: 20 },
      },
      {
        _id: new ObjectId(),
        eventName: 'NOVEMBER Statisztika',
        eventDate: '2025-11-30',
        competitionId: compId,
        eventKind: 'period_report',
        stats: { female: 999, male: 999 },
      },
    ];

    const mockDb = {
      collection: (name: string) => {
        if (name === 'organizations') {
          return { findOne: async () => null };
        }
        return {
          find: () => ({
            sort: () => ({
              project: () => ({
                toArray: async () => events,
              }),
            }),
          }),
        };
      },
    } as any;

    const allScope = await resolveCompetitionReportScope(mockDb, {
      _id: compId,
      slug: 'otp-bank-liga',
      name: 'OTP Bank Liga (NB I)',
    });
    expect(allScope.availableEditions).toEqual(['2025/2026', '2024/2025']);
    expect(allScope.events).toHaveLength(2);
    expect(allScope.aggregatedStats.totalFans).toBe(130);

    const editionScope = await resolveCompetitionReportScope(
      mockDb,
      { _id: compId, slug: 'otp-bank-liga', name: 'OTP Bank Liga (NB I)' },
      '2025/2026'
    );
    expect(editionScope.events).toHaveLength(1);
    expect(editionScope.aggregatedStats.totalFans).toBe(100);
  });

  it('strips zero/empty retired legacy stat keys on new writes while keeping real values intact', () => {
    const cleaned = stripRetiredZeroFields({
      female: 25,
      male: 30,
      indoor: 0,
      outdoor: 0,
      stadium: 0,
      eventTicketPurchases: 0,
      visitTiktok: 0,
      indoorLegacyWithData: 5,
    });
    expect(cleaned).toEqual({
      female: 25,
      male: 30,
      indoorLegacyWithData: 5,
    });
  });
});
