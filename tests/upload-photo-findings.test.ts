import { summarizeUploadFindings } from '@/lib/uploadPhotoFindings';

it('counts photos by group size and keeps model suggestions apart from names proven in each photo', () => {
  const row = { people: 2, personBoxes: 3, faceBoxes: 2, subjects: [{ hasCap: true }, { hasGlasses: false }],
    fashionNames: ['Nike', 'Adidas', 'Nike'], proven: ['ADIDAS'], moderation: { status: 'not_assessed' } };
  const sum = summarizeUploadFindings([row, { ...row, people: 0, excluded: true, proven: ['Nike'] }]);
  expect(sum).toMatchObject({ groupSizes: { 0: 1, 2: 1 }, personBoxes: 6, faceBoxes: 4, reviewed: 0,
    accessories: { withCap: 1, withoutGlasses: 1 }, candidates: [{ name: 'Adidas', count: 1 }, { name: 'Nike', count: 1 }] });
});
