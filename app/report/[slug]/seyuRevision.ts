const DARTS_EVENT_ID = '6af4222bf67f343074248810';
const VEGAS_TEMPLATE_ID = '6b099aeb12f88f6889315ece';

const SEYU_BATCH_01_TEMPLATE_BINDINGS = new Map<string, string | null>([
  ['6b228a0b6cc41b0dc0296d2d', null],
  ['6b20073d943dcb9b4c5b5b14', '6b250403049eee9f92a3e45c'],
  ['6b21a3ea7878e67fe83013f3', null],
  ['6b1936d245d12c6555c09db4', null],
  ['6b21189e148008eea29e070f', '6acf5e4125c12a5f5df6ecd4'],
  ['6b19369745d12c6555c09db3', null],
  ['6b1fa4489baf2920dbc5ad0b', '6a05b5d344819edf1d779946'],
  ['6b19367045d12c6555c09db2', null],
  ['6b19364e45d12c6555c09db1', null],
  ['6b15ab2f38fc5f86c2f5ff1f', null],
  ['6b15ab0038fc5f86c2f5ff1e', null],
  ['6b15aa6e38fc5f86c2f5ff1d', null],
]);

const SEYU_BATCH_02_TEMPLATE_BINDINGS = new Map<string, string | null>([
  ['6b15aa3238fc5f86c2f5ff1c', null],
  ['6b15a9a338fc5f86c2f5ff1a', null],
  ['6b1167f11dcb05652a38471f', null],
  ['6b1167cc1dcb05652a38471e', null],
  ['6b1167b21dcb05652a38471d', null],
  ['6b16850c8780008f4934f519', '6b16884fac8e59f5480f87d5'],
  ['6b1165f81dcb05652a38471c', null],
  ['6b1165df1dcb05652a38471b', null],
  ['6b1164841dcb05652a38471a', null],
  ['6b1164671dcb05652a384719', null],
  ['6b1164491dcb05652a384718', null],
  ['6b1292e0d58bb12fd97b557b', '6acf5e4125c12a5f5df6ecd4'],
]);


function selectRevision(tag: string, template: string | null, setting: string | undefined) {
  return setting === undefined || setting === 'approved-v1' ? { tag, template } : null;
}

export function selectSeyuRevision(eventId: string) {
  if (eventId === DARTS_EVENT_ID) {
    return selectRevision('darts-approved-v1', VEGAS_TEMPLATE_ID, process.env.DARTS_REPORT_REVISION);
  }

  const batch01Template = SEYU_BATCH_01_TEMPLATE_BINDINGS.get(eventId);
  if (batch01Template !== undefined) {
    return selectRevision('seyu-batch-01-approved-v1', batch01Template, process.env.SEYU_REPORT_BATCH_01_REVISION);
  }

  const batch02Template = SEYU_BATCH_02_TEMPLATE_BINDINGS.get(eventId);
  return batch02Template === undefined
    ? null
    : selectRevision('seyu-batch-02-approved-v1', batch02Template, process.env.SEYU_REPORT_BATCH_02_REVISION);
}

export type SeyuReportSource = {
  eventName?: unknown;
  eventDate?: unknown;
  shareAiReport?: unknown;
  reportTemplateId?: unknown;
  stats?: Record<string, unknown> | null;
  unverifiedStats?: Record<string, unknown> | null;
};

export function seyuReportData(source: SeyuReportSource, expectedTemplate: string | null) {
  const template = String(source.reportTemplateId ?? '') || null;
  if (template !== expectedTemplate || typeof source.eventName !== 'string' || !source.eventName.trim()) {
    return null;
  }

  function count(key: string) {
    const value = source.stats?.[key];
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      && !Object.hasOwn(source.unverifiedStats ?? {}, key) ? value : null;
  }

  const approved = count('approvedImages');
  const refused = count('rejectedImages');
  const total = approved !== null && refused !== null ? approved + refused : 0;
  let decisions = null;
  if (approved !== null && refused !== null && Number.isSafeInteger(total) && total > 0) {
    // Round one share to tenths, then use its complement to keep the printed total at 100%.
    const approvedTenths = Number((BigInt(approved) * BigInt(2000) + BigInt(total)) / (BigInt(2) * BigInt(total)));
    decisions = { approved, refused, total, approvedShare: approvedTenths / 10, refusedShare: (1000 - approvedTenths) / 10 };
  }

  const date = typeof source.eventDate === 'string' ? new Date(source.eventDate) : null;
  return {
    name: source.eventName,
    date: date && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
      : null,
    decisions,
    displaySeconds: count('screenTime') || null,
    venueScans: count('ventQr') || null,
    countriesReached: count('countriesReached') || null,
  };
}
