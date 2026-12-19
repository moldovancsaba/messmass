// The shared forms of figures that several screens computed on their own (register 846).
import { photoParts, storedPhotos } from '@/lib/eventTotals';
import { sharePct } from '@/lib/reportChartRules';

test('the stored photo count keeps a recorded 0 and falls back in order', () => {
  expect(storedPhotos({ images: 0, allImages: 5 })).toBe(0);
  expect(storedPhotos({ allImages: '7' })).toBe(7);
  expect(storedPhotos({ photoResultsReceived: 3 })).toBe(3);
  expect(storedPhotos({})).toBe(0);
});

test('photo parts add remote, hostess and selfie only', () => {
  expect(photoParts({ remoteImages: 2, hostessImages: '3', selfies: 4 })).toBe(9);
  expect(photoParts(undefined)).toBe(0);
});

test('a share has one decimal and is 0 without a whole', () => {
  expect(sharePct(1, 16)).toBe(6.3);
  expect(sharePct(1, 0)).toBe(0);
});
