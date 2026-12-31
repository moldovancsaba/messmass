// EGM review 2026-12-31 (register 887): the logic behind the serious phone and desktop fixes.
import { labelTableCells } from '@/lib/tableMarkdownUtils';
import { ReportCalculator } from '@/lib/report-calculator';
import {
  EMPTY_EVENT_HIERARCHY,
  buildEventHierarchyPayload,
  describeHierarchy,
  sportOfPartners,
} from '@/components/admin/EventHierarchyPicker';

it('labels every cell of a table with its column name, per row', () => {
  const html = labelTableCells(
    '<table><thead><tr><th>Name</th><th align="right">Fans "A"</th></tr></thead><tbody><tr><td>X</td><td>1</td></tr><tr><td>Y</td><td>2</td></tr></tbody></table>'
  );
  expect(html.match(/<td data-label="Name">/g)).toHaveLength(2);
  expect(html.match(/<td data-label="Fans &quot;A&quot;">/g)).toHaveLength(2);
});

it('a bar whose name is not recorded is left out, the others stay', () => {
  const chart = {
    chartId: 'most-visitors', type: 'bar', title: 'Most Visitors', isActive: true,
    elements: [
      { label: '{{visitorName1}}', formula: '[fans1]' },
      { label: '{{visitorName2}}', formula: '[fans2]' },
      { label: 'Fixed', formula: '[fans2]' },
    ],
  };
  const calc = new ReportCalculator([chart] as never, { visitorName1: 'MTK', fans1: 5, fans2: 7 } as never);
  expect(calc.calculateChart('most-visitors')?.elements?.map((e) => e.label)).toEqual(['MTK', 'Fixed']);
});

it('a new event takes its sport from the clubs and invents nothing', () => {
  const milan = { categorizedHashtags: { sport: ['soccer'] } };
  expect(sportOfPartners([milan, { sportsDb: { strSport: 'Soccer' } }])).toBe('football');
  expect(sportOfPartners([milan, { sportsDb: { strSport: 'Ice Hockey' } }])).toBe('');
  expect(sportOfPartners([undefined, {}])).toBe('');
  expect(describeHierarchy(EMPTY_EVENT_HIERARCHY)).toBe('Sport: Not set · Gender: Not set · Season: Not set');
  expect(buildEventHierarchyPayload(EMPTY_EVENT_HIERARCHY, []).competition).toMatchObject({ sport: '', division: '', season: null });
});
