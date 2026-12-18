const LEADING_STOPWORDS = new Set(
  'the a an this that these those in on at for and but or as with by from its it their his her our we they meanwhile also while after before over under across both each separately similarly elsewhere however together why what how when where who which if despite following amid among during'.split(' '),
);
const MONTHS = new Set('january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'.split(' '));

const CAPITALIZED_RUN = /\b[A-Z][\w&'’.-]*(?:\s+[A-Z][\w&'’.-]*)+/g;
const PRODUCT_WITH_VERSION = /\b[A-Z][A-Za-z]*(?:[ -][A-Z][A-Za-z]*)*[ -]?v?\d+(?:\.\d+)*(?:[ -][A-Z][a-z]+)*\b/g;
const PERCENT = /\b\d+(?:\.\d+)?\s?(?:%|percent\b|percentage points?\b)/gi;
const MONEY = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:trillion|billion|million|thousand|[TBMK])\b)?/gi;
const WITH_UNIT = /\b\d[\d,]*(?:\.\d+)?[\s-]?(?:x|times|GW|MW|GB|TB|tokens?|parameters|params|hours?|minutes?|pages?|GPUs?|employees|users|subscribers|qubits|satellites)\b/gi;

function stripLeading(words: string[]): string[] {
  let i = 0;
  while (i < words.length && LEADING_STOPWORDS.has(words[i].toLowerCase())) i++;
  return words.slice(i);
}

function cleanName(raw: string): string | null {
  const words = stripLeading(raw.replace(/['’]s$/, '').replace(/[.,;:]+$/, '').split(/\s+/));
  if (words.length === 0 || !/[A-Za-z]/.test(words.join(''))) return null;
  if (MONTHS.has(words[0].toLowerCase())) return null;
  return words.join(' ');
}

function normalizeNumber(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/percentage points?/, 'pp')
    .replace(/\s?percent/, '%')
    .replace(/\btrillion\b/, 't')
    .replace(/\bbillion\b/, 'b')
    .replace(/\bmillion\b/, 'm')
    .replace(/\bthousand\b/, 'k')
    .replace(/[\s,-]/g, '')
    .replace(/s$/, '');
}

export function extractEntities(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.match(CAPITALIZED_RUN) ?? []) {
    const name = cleanName(m);
    if (name && name.split(' ').length >= 2) out.add(name.toLowerCase());
  }
  for (const m of text.match(PRODUCT_WITH_VERSION) ?? []) {
    const name = cleanName(m);
    if (name && /\d/.test(name) && !/^\d+$/.test(name)) out.add(name.toLowerCase());
  }
  for (const re of [PERCENT, MONEY, WITH_UNIT]) {
    for (const m of text.match(re) ?? []) out.add(normalizeNumber(m));
  }
  return out;
}

export interface Section {
  key: string;
  text: string;
}

export interface Repeat {
  entity: string;
  sections: string[];
}

export function crossSectionRepeats(sections: Section[], excluded: string[] = ['brief']): Repeat[] {
  const where = new Map<string, Set<string>>();
  for (const s of sections) {
    if (excluded.includes(s.key)) continue;
    for (const e of extractEntities(s.text)) {
      const set = where.get(e) ?? new Set<string>();
      set.add(s.key);
      where.set(e, set);
    }
  }
  const repeats = [...where]
    .filter(([, keys]) => keys.size > 1)
    .map(([entity, keys]) => ({ entity, sections: [...keys] }));
  const subsumed = (r: Repeat) =>
    repeats.some((o) => o !== r && o.entity.startsWith(`${r.entity} `) && r.sections.every((s) => o.sections.includes(s)));
  return repeats
    .filter((r) => !subsumed(r))
    .sort((a, b) => b.sections.length - a.sections.length || a.entity.localeCompare(b.entity));
}
