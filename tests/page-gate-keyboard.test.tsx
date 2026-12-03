// tests/page-gate-keyboard.test.tsx
// WHAT: The page password gate (the SZRT classic view uses it with pageType "hashtag") unlocks by keyboard alone:
//     a native form with a labelled password field and a submit button, so Tab reaches the field and Enter submits
//     (security-embargo issue 10).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PagePasswordLogin from '@/components/PagePasswordLogin';

jest.mock('@/components/PagePasswordLogin.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

describe('page password gate keyboard path', () => {
  const html = renderToStaticMarkup(<PagePasswordLogin pageId="tippmixreport2026" pageType="hashtag" onSuccess={() => undefined} />);

  it('is a native form: the field and the submit button are in it, Enter submits', () => {
    const form = html.match(/<form[\s\S]*<\/form>/)?.[0] ?? '';
    expect(form).toMatch(/<input[^>]*id="page-password-input"[^>]*type="password"/);
    expect(form).toMatch(/<button[^>]*type="submit"/);
  });

  it('labels the field and keeps everything in the tab order', () => {
    expect(html).toContain('<label for="page-password-input"');
    expect(html).not.toMatch(/tabindex="-1"/);
  });
});
