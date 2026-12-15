import { escapeRegex } from './regex';

export interface UnifiedSearchHit {
  id: string;
  name: string;
  detail?: string;
  href: string;
  reportHref?: string;
}

export interface SearchResultItem {
  id: string;
  type: 'event' | 'partner' | 'organization' | 'competition' | 'hashtag';
  title: string;
  subtitle?: string;
  adminHref: string;
  classicReportHref?: string | null;
  aiReportHref?: string | null;
}

// Match Hungarian names typed with or without accents. Keep punctuation literal.
const vowels: Record<string, string> = {
  a: '[aá]', e: '[eé]', i: '[ií]', o: '[oóöő]', u: '[uúüű]',
};

export function adminSearchPattern(query: string) {
  const pattern = Array.from(query.normalize('NFC'), char => {
    const base = char.normalize('NFD')[0].toLowerCase();
    return vowels[base] ?? escapeRegex(char);
  }).join('');
  return new RegExp(pattern, 'i');
}

const groups = {
  partners: 'partner', organizations: 'organization', events: 'event',
  competitions: 'competition', hashtags: 'hashtag',
} as const;

export function searchResults(hits: Record<keyof typeof groups, UnifiedSearchHit[]>): SearchResultItem[] {
  return (Object.keys(groups) as Array<keyof typeof groups>).flatMap(group => {
    const type = groups[group];
    return hits[group].map(hit => {
      const slug = hit.reportHref?.split('/').pop();
      return {
        id: hit.id, type, title: hit.name, subtitle: hit.detail, adminHref: hit.href,
        classicReportHref: hit.reportHref,
        aiReportHref: slug ? `/interactive-report/${type}/${slug}` : null,
      };
    });
  });
}
