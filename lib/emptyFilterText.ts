// lib/emptyFilterText.ts
// WHAT: What a filter report says when it has no events: nobody carries the hashtag, or none fall in its period.

export function emptyFilterText(hashtags: string[], outsidePeriod: boolean): { title: string; message: string } {
  const names = hashtags.map((tag) => `#${tag}`).join(' + ');
  if (outsidePeriod) {
    return { title: 'No events in this period', message: `The events with ${names} are outside the period of this report.` };
  }
  if (hashtags.length > 1) {
    return { title: 'No events carry these hashtags', message: `No event carries ${names} together. The report fills itself when the first one does.` };
  }
  return {
    title: 'No events carry this hashtag',
    message: `No event carries ${names || 'it'}. Check the spelling in the link. The report fills itself when the first event has it.`,
  };
}
