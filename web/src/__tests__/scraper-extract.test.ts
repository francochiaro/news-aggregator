import { extractMainContent } from '../lib/scraper/extract';
import { assessExtractedText } from '../lib/scraper';

function page(body: string, title = 'Example Story | Example News'): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<meta property="og:title" content="Example Story"></head><body>${body}</body></html>`;
}

const paragraphs = [
  'Example Corp said on Tuesday that it would open a new research lab focused on battery chemistry, hiring roughly two hundred scientists over the next two years.',
  'The company expects the lab to shorten its product cycle, which currently runs about eighteen months from prototype to production for each new cell design.',
  'Analysts said the move puts pressure on rivals that still license most of their chemistry from university partners rather than developing it in house.',
  'The first results from the lab are expected late next year, according to a person familiar with the plans who asked not to be named.',
];

describe('extractMainContent', () => {
  const html = page(`
    <nav><a href="/">Home</a> <a href="/tech">Tech</a></nav>
    <header><div>Example News</div></header>
    <main><article>
      <h1>Example Story</h1>
      <div>Text settings</div>
      <div>Story text</div>
      ${paragraphs.map(p => `<p>${p}</p>`).join('\n')}
      <p>Advertisement</p>
      <figure><img src="/a.png" alt=""><figcaption>Photo: Getty Images</figcaption></figure>
      <ul><li>First takeaway from the announcement</li><li>Second takeaway from the announcement</li></ul>
    </article></main>
    <footer><p>© 2026 Example News. All rights reserved.</p></footer>
  `);

  it('keeps paragraph breaks between blocks', () => {
    const result = extractMainContent(html, 'https://example.com/story');
    expect(result).not.toBeNull();
    const blocks = result!.text.split(/\n\n+/);
    for (const p of paragraphs) {
      expect(blocks).toContain(p);
    }
  });

  it('drops navigation, footer and known boilerplate lines', () => {
    const text = extractMainContent(html, 'https://example.com/story')!.text;
    expect(text).not.toMatch(/Text settings/);
    expect(text).not.toMatch(/Story text/);
    expect(text).not.toMatch(/^Advertisement$/m);
    expect(text).not.toMatch(/All rights reserved/);
    expect(text).not.toMatch(/Home\s+Tech/);
  });

  it('keeps list items as separate lines', () => {
    const text = extractMainContent(html, 'https://example.com/story')!.text;
    expect(text).toMatch(/- First takeaway from the announcement/);
    expect(text).toMatch(/- Second takeaway from the announcement/);
  });

  it('returns a title', () => {
    expect(extractMainContent(html, 'https://example.com/story')!.title).toMatch(/Example Story/);
  });

  it('returns null for empty input', () => {
    expect(extractMainContent('', 'https://example.com/')).toBeNull();
  });
});

describe('assessExtractedText', () => {
  it('rejects text below the minimum length', () => {
    expect(assessExtractedText('Key Points In this article', undefined, '<html></html>')).toBe('too_short');
  });

  it('detects paywalls', () => {
    const text = `${paragraphs[0]}\n\nSubscribe now to continue reading this story.`;
    expect(assessExtractedText(text, 'Example', '<html></html>')).toBe('paywall');
  });

  it('detects bot walls', () => {
    expect(assessExtractedText('Checking your browser before accessing the site.', 'Just a moment...', '')).toBe('blocked');
  });

  it('detects JavaScript shells', () => {
    expect(assessExtractedText('You need to enable JavaScript to run this app.', 'App', '<div id="root"></div>')).toBe('js_shell');
  });

  it('accepts real article text', () => {
    expect(assessExtractedText(paragraphs.join('\n\n'), 'Example Story', '')).toBeNull();
  });
});
