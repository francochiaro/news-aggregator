const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const SQLITE_DATETIME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

/**
 * Date-only strings are calendar days, not instants: `new Date('2026-12-14')` is UTC midnight and
 * renders as Dec 13 west of Greenwich. SQLite `datetime('now')` values are UTC without a marker.
 */
export function parseDate(value: string): Date {
  const dateOnly = DATE_ONLY.exec(value);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  if (SQLITE_DATETIME.test(value)) {
    return new Date(value.replace(' ', 'T') + 'Z');
  }
  return new Date(value);
}

export function formatDay(value: string, options?: Intl.DateTimeFormatOptions): string {
  return parseDate(value).toLocaleDateString('en-US', options ?? { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRange(start: string, end: string): string {
  const s = parseDate(start);
  const e = parseDate(end);
  const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  if (s.getFullYear() !== e.getFullYear()) {
    return `${month(s)} ${s.getDate()}, ${s.getFullYear()} – ${month(e)} ${e.getDate()}, ${e.getFullYear()}`;
  }
  if (s.getMonth() !== e.getMonth()) {
    return `${month(s)} ${s.getDate()} – ${month(e)} ${e.getDate()}, ${e.getFullYear()}`;
  }
  if (s.getDate() === e.getDate()) {
    return `${month(s)} ${s.getDate()}, ${s.getFullYear()}`;
  }
  return `${month(s)} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`;
}

export function formatDayHeading(value: string): string {
  return parseDate(value).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

export function parseReadingMinutes(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (!value) return null;
  const match = /(\d+)/.exec(value);
  return match ? Number(match[1]) : null;
}

export function formatReadingTime(value: string | number | null | undefined): string | null {
  const minutes = parseReadingMinutes(value);
  return minutes ? `${minutes} min` : null;
}

export function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

const PARAGRAPH_TARGET = 480;
const SENTENCE_BOUNDARY = /(?<=[.!?][)"”’]?)\s+(?=[A-Z0-9"“‘(])/;

function isProseBlock(block: string): boolean {
  return !/^\s*([-*+]\s|\d+\.\s|#|>|```|\|)/.test(block) && !block.includes('\n');
}

/** Splits long prose blocks into paragraphs of a few sentences; markdown structure is left alone. */
export function toReadableParagraphs(text: string): string[] {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const paragraphs: string[] = [];
  for (const block of blocks) {
    if (block.length <= PARAGRAPH_TARGET * 1.4 || !isProseBlock(block)) {
      paragraphs.push(block);
      continue;
    }
    let current = '';
    for (const sentence of block.split(SENTENCE_BOUNDARY)) {
      if (current && current.length + sentence.length > PARAGRAPH_TARGET) {
        paragraphs.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }
    if (current) paragraphs.push(current);
  }
  return paragraphs;
}
