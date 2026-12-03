// tests/typed-report-path.test.ts
// WHAT: One prefix table maps every catch-all interactive slug to its typed, gated route (messmass issue 582).
import { typedReportPath, typedReportType } from '@/lib/reportPaths';

describe('typedReportPath', () => {
  it.each([
    ['event-65a0000000000000000000e1', true, '/report/event/65a0000000000000000000e1?report=classic'],
    ['event-0f3c9a2e-1111-4b2b-9c3d-123456789abc', true, '/report/event/0f3c9a2e-1111-4b2b-9c3d-123456789abc?report=classic'],
    ['organization-chl', true, '/report/organization/chl?report=classic'],
    ['filter-abc123', true, '/report/filter/abc123?report=classic'],
    ['partner-view-p1', true, '/report/partner/view-p1?report=classic'],
    ['view-p1', true, '/report/partner/view-p1?report=classic'],
    ['hashtag-mtkfans', true, '/report/hashtag/mtkfans'],
    ['%23mtkfans', true, '/report/hashtag/mtkfans'],
    ['szrt', true, '/report/hashtag/tippmixreport2026?report=classic'],
    ['SZERENCSEJATEK', false, '/report/hashtag/tippmixreport2026'],
    ['hashtag-tippmixreport2026', false, '/report/hashtag/tippmixreport2026'],
    ['event-e1', false, '/report/event/e1'],
    ['view-p1', false, '/report/partner/view-p1'],
  ])('%s (classic %s) -> %s', (slug, classic, target) => {
    expect(typedReportPath(slug, { classic })).toBe(target);
  });

  it('keeps the variant and encodes identifiers once', () => {
    expect(typedReportPath('partner-a b', { classic: true, variant: 'season-2026' })).toBe(
      '/report/partner/a%20b?variant=season-2026&report=classic'
    );
    expect(typedReportPath('hashtag-caf%C3%A9', { classic: false })).toBe('/report/hashtag/caf%C3%A9');
  });

  it('reads a partner named like a static segment as a partner', () => {
    expect(typedReportPath('event', { classic: true })).toBe('/report/partner/event?report=classic');
    expect(typedReportType('filter')).toBe('partner');
  });
});
