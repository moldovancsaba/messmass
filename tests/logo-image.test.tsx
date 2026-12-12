// WHAT: LogoImage shows the real logo when there is one and the standard circle with the initial when there is none.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LogoImage from '@/components/LogoImage';

describe('LogoImage', () => {
  it('keeps a real logo address', () => {
    const html = renderToStaticMarkup(<LogoImage src="https://x/y.png" name="Mr Vegas" />);
    expect(html).toContain('src="https://x/y.png"');
    expect(html).toContain('alt="Mr Vegas logo"');
  });

  it('draws the circle with the initial when there is no logo', () => {
    for (const src of [undefined, null, '', '  ']) {
      const html = renderToStaticMarkup(<LogoImage src={src} name="Mr Vegas" />);
      expect(html).toContain('data:image/svg+xml');
      expect(html).toContain('%3EM%3C');
    }
  });
});
