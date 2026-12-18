import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';

const BLOCK_TAGS = new Set([
  'P', 'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'FOOTER', 'ASIDE', 'NAV',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE',
  'TABLE', 'TR', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'HR',
]);

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'BUTTON', 'FORM', 'SELECT', 'INPUT', 'TEXTAREA']);

const FALLBACK_STRIP_SELECTOR = 'script, style, noscript, template, svg, iframe, nav, header, footer, aside, form, [role="navigation"], [role="banner"], [role="contentinfo"], [aria-hidden="true"]';

const BOILERPLATE_LINES: RegExp[] = [
  /^advertisement$/i,
  /^(sponsored|sponsored content|ad)$/i,
  /^(share|tweet|email|print|save|copy link|comments?)( this)?( (article|story|post))?$/i,
  /^share (on|via) /i,
  /^(sign up|subscribe)( to| for)? (our|the) (free )?(newsletter|daily|weekly)/i,
  /^(read more|related|recommended|more from|most popular|trending)( stories| articles)?:?$/i,
  /^follow us( on)?/i,
  /^(photo|image|illustration|video|credit)( credit)?:\s/i,
  /^(getty images|reuters|associated press|ap photo|bloomberg)$/i,
  /^text settings$/i,
  /^story text$/i,
  /^size (small|standard|large)/i,
  /^minimize to nav$/i,
  /^(key points|in this article)$/i,
  /^(©|copyright)\s/i,
  /all rights reserved\.?$/i,
  /^(skip to (main )?content|back to top|toggle navigation|menu|search|close)$/i,
  /^listen to (this )?(article|story)/i,
  /^\d+ min(ute)? read$/i,
  /^(updated|published)\s+\w+ \d{1,2},? \d{4}/i,
];

function walk(node: Node, out: string[], inPre: boolean): void {
  if (node.nodeType === 3) {
    const text = node.textContent ?? '';
    out.push(inPre ? text : text.replace(/\s+/g, ' '));
    return;
  }
  if (node.nodeType !== 1) return;

  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (SKIP_TAGS.has(tag)) return;
  if (tag === 'BR') {
    out.push('\n');
    return;
  }

  const isBlock = BLOCK_TAGS.has(tag);
  if (isBlock) out.push('\n\n');
  if (tag === 'LI') out.push('- ');
  if (tag === 'TD' || tag === 'TH') out.push(' ');

  const pre = inPre || tag === 'PRE';
  for (const child of Array.from(el.childNodes)) {
    walk(child, out, pre);
  }
  if (isBlock) out.push('\n\n');
}

function isBoilerplateLine(line: string): boolean {
  return BOILERPLATE_LINES.some(pattern => pattern.test(line));
}

/**
 * Plain text with paragraph breaks preserved and known boilerplate lines removed.
 */
export function nodeToText(root: Node): string {
  const out: string[] = [];
  walk(root, out, false);
  const lines = out
    .join('')
    .split('\n')
    .map(line => line.replace(/[ \t ]+/g, ' ').trim());

  const kept: string[] = [];
  for (const line of lines) {
    if (line && isBoilerplateLine(line)) continue;
    if (!line && kept[kept.length - 1] === '') continue;
    kept.push(line);
  }

  return kept
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^- *\n+/gm, '')
    .trim();
}

function metaContent(document: Document, selector: string): string | undefined {
  const value = document.querySelector(selector)?.getAttribute('content');
  return value ? value.trim() : undefined;
}

function cleanTitle(title: string | null | undefined): string | undefined {
  const trimmed = title?.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Extract the main readable text of an HTML page. Pure: no network access.
 * Returns null when no meaningful text could be found.
 */
export function extractMainContent(html: string, url: string): { text: string; title?: string } | null {
  if (!html || !html.trim()) return null;

  let document: Document;
  try {
    document = parseHTML(html).document as unknown as Document;
  } catch {
    return null;
  }

  const fallbackTitle = cleanTitle(
    metaContent(document, 'meta[property="og:title"]') ??
      metaContent(document, 'meta[name="twitter:title"]') ??
      document.querySelector('title')?.textContent
  );

  let text = '';
  let title = fallbackTitle;

  try {
    const clone = parseHTML(html).document as unknown as Document;
    const reader = new Readability<Node>(clone, {
      serializer: (node: Node) => node,
      charThreshold: 300,
    });
    const article = reader.parse();
    if (article?.content) {
      text = nodeToText(article.content);
      title = cleanTitle(article.title) ?? fallbackTitle;
    }
  } catch (error) {
    console.warn(`[Extract] Readability failed for ${url}: ${error instanceof Error ? error.message : error}`);
  }

  if (text.length < 200) {
    const body = document.querySelector('article') ?? document.querySelector('main') ?? document.body;
    if (body) {
      for (const el of Array.from(body.querySelectorAll(FALLBACK_STRIP_SELECTOR))) {
        el.remove();
      }
      const fallbackText = nodeToText(body);
      if (fallbackText.length > text.length) text = fallbackText;
    }
  }

  if (!text) return null;
  return title ? { text, title } : { text };
}
