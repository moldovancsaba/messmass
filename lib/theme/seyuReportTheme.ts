/**
 * The SEYU Report Theme palette (owner, 2026-11-30): colours, shapes and font of https://seyuselfies.com/en/ (site.min.css).
 * Lives in lib/theme/ because colours are data here (the design guard allows raw colours only in this lane).
 * Used by scripts/create-seyu-report.ts, which stored the theme in report_styles.
 */

import { DEFAULT_STYLE } from '../reportStyleTypes';

export const SEYU_THEME_NAME = 'SEYU Report Theme';
export const SEYU_NAVY = '#1b1f3c';
export const SEYU_MAGENTA = '#b82786';

// seyuselfies.com: navy #1B1F3C, blue #2D5780, magenta #B82786, page #F1F4F8, line #E3E3E3, muted #5B6070, cards 20px, soft navy shadow
export const SEYU_THEME = {
  ...DEFAULT_STYLE,
  name: SEYU_THEME_NAME,
  description: 'Built from seyuselfies.com: navy text, magenta accent, light grey page, white rounded cards, Montserrat.',
  fontFamily: 'Montserrat',
  pageBackground: '#f1f4f8ff',
  heroBackground: '#f1f4f8ff',
  headingColor: '#1b1f3cff',
  blockTitleColor: '#1b1f3cff',
  textLinkColor: '#b82786ff',
  textMutedBackground: '#eceef4ff',
  exportButtonBackground: '#b82786ff',
  exportButtonText: '#ffffffff',
  exportButtonHoverBackground: '#1b1f3cff',
  chartBackground: '#ffffffff',
  chartBorder: '#e3e3e3ff',
  chartTitleColor: '#1b1f3cff',
  chartLabelColor: '#5b6070ff',
  chartValueColor: '#1b1f3cff',
  textColor: '#1b1f3cff',
  kpiIconColor: '#b82786ff',
  barColor1: '#1b1f3cff',
  barColor2: '#2d5780ff',
  barColor3: '#b82786ff',
  barColor4: '#95aabeff',
  barColor5: '#8d93b4ff',
  chartBarTrackBackground: '#eceef4ff',
  pieColor1: '#1b1f3cff',
  pieColor2: '#b82786ff',
  pieBorderColor: '#ffffffff',
  chartTooltipBackground: '#1b1f3cf2',
  chartTooltipText: '#ffffffff',
  landingHeroBgStart: '#1b1f3cff',
  landingHeroBgMid: '#2d5780ff',
  landingHeroBgEnd: '#1b1f3cff',
  cardBorderRadius: '1.25rem',
  cardShadow: '0 20px 46px -34px rgba(27, 31, 60, 0.35)',
};

