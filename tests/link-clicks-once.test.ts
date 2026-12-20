// tests/link-clicks-once.test.ts
// WHAT: a link shared by several events counts once in their total (register 855).

import { countLinkClicksOnce } from '@/lib/linkClicks';

const event = (_id: string, total: number, qr = 0) => ({ _id, stats: { bitlyTotalClicks: total, bitlyClicksFromQRCode: qr } });
const clicks = new Map([['shared', { total: 500, unique: 400 }], ['own', { total: 30, unique: 20 }], ['lone', { total: 90, unique: 80 }]]);

describe('countLinkClicksOnce', () => {
  it('counts a shared link once and leaves an event that shares nothing as it was', () => {
    const events = [event('a', 500, 6), event('b', 530, 9), event('c', 70, 4)];
    const totals = { bitlyTotalClicks: 1100 + 1000, bitlyClicksFromQRCode: 19 }; // 1000 = the report's own starting figure
    countLinkClicksOnce(totals, events, new Map([['a', ['shared']], ['b', ['shared', 'own']], ['c', ['lone']]]), clicks);
    expect(totals.bitlyTotalClicks).toBe(1000 + 530 + 70);
    expect(totals.bitlyClicksFromQRCode).toBe(9 + 4);
  });

  it('changes nothing when no link is shared', () => {
    const totals = { bitlyTotalClicks: 570 };
    countLinkClicksOnce(totals, [event('a', 500), event('c', 70)], new Map([['a', ['shared']], ['c', ['lone']]]), clicks);
    expect(totals.bitlyTotalClicks).toBe(570);
  });
});
