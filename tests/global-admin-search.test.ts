import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/search/route';
import { adminSearchPattern } from '@/lib/adminSearch';

jest.mock('@/lib/apiGuards', () => ({ requireAdmin: async () => null }));
jest.mock('@/lib/db', () => ({
  getDb: async () => ({
    collection: (name: string) => ({
      find: (query: { $or?: Array<{ name: RegExp }> }) => ({
        sort() { return this; },
        limit() { return this; },
        async toArray() {
          return name === 'partners' && query.$or?.[0].name.test('Ferencvárosi TC')
            ? [{ _id: 'club', name: 'Ferencvárosi TC', viewSlug: 'ftc' }] : [];
        },
      }),
    }),
  }),
}));

it.each(['ferencvárosi', 'Ferencvarosi', 'FERENCVÁROSI'])('returns header links for %s alongside grouped hits', async q => {
  const response = await GET(new NextRequest('https://localhost/api/admin/search?q=' + encodeURIComponent(q)));
  const data = await response.json();
  expect(data.partners).toHaveLength(1);
  expect(data.results).toEqual([expect.objectContaining({
    title: 'Ferencvárosi TC', type: 'partner', adminHref: '/admin/partners/club',
    classicReportHref: '/partner-report/ftc', aiReportHref: '/interactive-report/partner/ftc',
  })]);
});

it('treats punctuation literally', () => {
  expect(adminSearchPattern('.*').test('Ferencvárosi TC')).toBe(false);
  expect(adminSearchPattern('FTC (A)').test('FTC (A)')).toBe(true);
});
