// lib/theme/logoFallbackPalette.ts
// WHAT: The colours of the generated stand-in logo (a solid circle with an initial); see lib/logoFallback.ts.
// WHY: A data-URI image cannot use CSS variables, and raw colours are only allowed in theme files.
// ponytail: fixed palette (white text passes 4.5:1 on each), the name picks one so neighbours differ; add colors only if clashes show.
export const LOGO_FALLBACK_PALETTE = ['#1e40af', '#047857', '#92400e', '#6d28d9', '#be123c', '#0e7490', '#3f6212', '#86198f', '#9a3412', '#334155'];
export const LOGO_FALLBACK_TEXT = '#ffffff';
