// tests/empty-filter-text.test.ts
import { emptyFilterText } from '@/lib/emptyFilterText';

it('names what is missing: the hashtag, the combination or the period', () => {
  expect(emptyFilterText(['nope'], false)).toMatchObject({ title: 'No events carry this hashtag', message: expect.stringContaining('#nope') });
  expect(emptyFilterText(['a', 'b'], false)).toMatchObject({ title: 'No events carry these hashtags', message: expect.stringContaining('#a + #b') });
  expect(emptyFilterText(['a'], true).title).toBe('No events in this period');
});
