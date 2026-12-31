import { variantLabel, variantSubtitle } from '@/lib/variantLabel';
import { partnerWorkspaceTabs } from '@/lib/partnerWorkspaceTabs';

describe('report names a client reads (888)', () => {
  it('never shows the internal name of the default report', () => {
    expect(variantLabel('DEFAULT')).toBe('All events');
    expect(variantSubtitle({ name: 'DEFAULT', period: { label: 'All Time' } })).toBe('All events');
    expect(variantSubtitle({ name: 'DEFAULT', period: { label: 'This Year' } })).toBe('This Year');
    expect(variantSubtitle({ name: 'Home games', period: { label: 'This Year' } })).toBe('Home games · This Year');
    expect(variantSubtitle(null)).toBeUndefined();
  });

  it('gives every partner page the same tabs, by public name when there is one', () => {
    expect(partnerWorkspaceTabs('1').map((t) => t.label)).toEqual(partnerWorkspaceTabs('1', 'a').map((t) => t.label));
    expect(partnerWorkspaceTabs('1', 'a')[3].href).toBe('/partner-report/a');
    expect(partnerWorkspaceTabs('1')[3].href).toBe('/partner-report/1');
  });
});
