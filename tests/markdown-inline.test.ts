/** Owner answer 584 (2026-12-01): inline markdown inside paragraphs renders instead of showing raw markers. */
import { parseMarkdown } from '@/lib/markdownUtils';

describe('parseMarkdown paragraphs', () => {
  it('renders bold, italic, links and line breaks', () => {
    const html = parseMarkdown('**Bold** and *italic*\nnext line [site](https://example.com)');
    expect(html).toContain('<strong>Bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<br');
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain('**');
  });

  it('keeps <br> written as HTML', () => {
    expect(parseMarkdown('one<br>two')).toMatch(/one[\s\S]*<br>[\s\S]*two/);
  });
});
