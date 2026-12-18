const BLOCK_OPEN = /<(p|li|td|blockquote|h[1-6])\b[^>]*>/gi;
const BLOCK_CLOSE = /<\/(p|li|td|blockquote|h[1-6])>/i;

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&#8217;|&rsquo;/g, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateAtSentence(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const truncated = text.substring(0, maxLength);
  const lastPeriod = truncated.lastIndexOf('.');
  if (lastPeriod > maxLength * 0.6) return truncated.substring(0, lastPeriod + 1);
  return truncated.trim() + '...';
}

/**
 * Plain text of the block element (paragraph, list item, cell) that contains the given range.
 */
export function enclosingBlockText(html: string, start: number, end: number, maxLength = 500): string {
  let blockStart = -1;
  BLOCK_OPEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BLOCK_OPEN.exec(html)) !== null && match.index <= start) {
    blockStart = match.index;
  }
  if (blockStart === -1 || start - blockStart > 4000) return '';

  const rest = html.slice(end);
  const close = rest.match(BLOCK_CLOSE);
  const blockEnd = close && close.index !== undefined && close.index < 4000 ? end + close.index : Math.min(html.length, end + 1000);

  return truncateAtSentence(stripHtmlToText(html.slice(blockStart, blockEnd)), maxLength);
}
