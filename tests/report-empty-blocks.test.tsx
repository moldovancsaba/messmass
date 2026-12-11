/**
 * Owner 2026-12-11: no data, no chart; a missing part is hidden; a comparison needs something to compare.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ExecutiveBentoGrid, { type ExecutiveBentoGridProps } from '@/components/theme/interactive-report/ExecutiveBentoGrid';
import FanmassClubsMatrix from '@/components/theme/interactive-report/FanmassClubsMatrix';
import FanmassSportsDemographics from '@/components/theme/interactive-report/FanmassSportsDemographics';
import TerritoryMapCanvas, { mappedVenues } from '@/components/theme/interactive-report/TerritoryMapCanvas';
import { comparableSports } from '@/lib/reportChartRules';
import { fansWithMerch } from '@/lib/fanMerch';

const noop = () => {};
const bare: ExecutiveBentoGridProps = {
  scopeName: 'Event', eventsCount: 1, totalPhotos: 240, analyzedImages: 240, fanAppearances: 0, registeredFans: null,
  resolvedOptIns: 0, resolvedRegistered: 0, resolvedCtaClicks: 0, optInRate: null, vettingApprovalRate: null,
  genders: null, ageGroups: null, brands: [], clubs: [],
  onSelectBrand: noop, onSelectClub: noop, onViewAllBrands: noop, onViewAllClubs: noop,
};

const sport = { images: 10, people: 20, genders: { male: 12, female: 8 }, ageGroups: { children: 0, teens: 0, adults: 20, seniors: 0 } };

describe('blocks with nothing to show are not rendered', () => {
  it('draws no club, brand or journey card when there is nothing to put in it', () => {
    const html = renderToStaticMarkup(<ExecutiveBentoGrid {...bare} />);
    expect(html).not.toContain('Clubs and federations');
    expect(html).not.toContain('Brand Visibility');
    expect(html).not.toContain('Opt-in'); // one count is not a journey
    expect(renderToStaticMarkup(<FanmassClubsMatrix clubs={[]} totalPhotosProcessed={240} />)).toBe('');
  });

  it('compares sports only when there are two of them', () => {
    expect(comparableSports(['Basketball'])).toBe(false);
    expect(comparableSports(['Basketball', 'Other'])).toBe(false);
    expect(comparableSports(['Basketball', 'basketball'])).toBe(false); // two matches of one sport are not two sports
    expect(comparableSports(['Basketball', 'Football'])).toBe(true);
    const one = <FanmassSportsDemographics sportsBreakdown={{ Basketball: sport } as never} totalPeople={20} />;
    expect(renderToStaticMarkup(one)).toBe('');
    const two = <FanmassSportsDemographics sportsBreakdown={{ Basketball: sport, Football: sport } as never} totalPeople={40} />;
    expect(renderToStaticMarkup(two)).toContain('Cross-Sport');
  });

  it('draws no map when no venue of the report is known to it', () => {
    const abroad = [{ cleanName: 'Foreign Club x Visitors', matchName: '', partnerName: '', venue: 'A hall abroad' }] as never;
    expect(mappedVenues(abroad, null)).toEqual([]);
    expect(renderToStaticMarkup(<TerritoryMapCanvas matches={abroad} embedded />)).toBe('');
  });
});

describe('fans with merchandise', () => {
  it('counts one person per item seen, never more than the people in the photo', () => {
    expect(fansWithMerch({ kit: 2, scarf: 1, logo: 5, banner: 1 }, 10)).toBe(3);
    expect(fansWithMerch({ kit: 2, flag: 2 }, 3)).toBe(3);
    expect(fansWithMerch(undefined, 8)).toBe(0);
  });

  it('headlines the number on the overview, and shows no card without one', () => {
    const html = renderToStaticMarkup(<ExecutiveBentoGrid {...bare} fanAppearances={2974} fansWithMerch={146} detectedMerchandise={{ kit: 64, jersey: 18, logo: 71 }} />);
    expect(html).toContain('Fans with merchandise');
    expect(html).toContain('146');
    expect(html).toContain('Jerseys and kits');
    expect(html).not.toContain('logo');
    expect(renderToStaticMarkup(<ExecutiveBentoGrid {...bare} detectedMerchandise={{ logo: 71 }} />)).not.toContain('merchandise');
  });
});

describe('opt-ins against registrations', () => {
  it('never says more opted in than the records it names', () => {
    const html = renderToStaticMarkup(<ExecutiveBentoGrid {...bare} resolvedOptIns={7060} resolvedRegistered={5429} />);
    expect(html).not.toContain('of 5,429');
    expect(renderToStaticMarkup(<ExecutiveBentoGrid {...bare} resolvedOptIns={87} resolvedRegistered={100} />)).toContain('87 of 100 records');
  });
});
