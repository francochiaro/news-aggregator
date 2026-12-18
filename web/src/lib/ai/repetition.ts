const LEADING_STOPWORDS = new Set(
  'the a an this that these those in on at for and but or as with by from its it their his her our we they meanwhile also while after before over under across both each separately similarly elsewhere however together why what how when where who which if despite following amid among during'.split(' ')
);
const MONTHS = new Set('january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'.split(' '));

const CAPITALIZED_RUN = /\b[A-Z][\w&'’.-]*(?:\s+[A-Z][\w&'’.-]*)+/g;
const PRODUCT_WITH_VERSION = /\b[A-Z][A-Za-z]*(?:[ -][A-Z][A-Za-z]*)*[ -]?v?\d+(?:\.\d+)*(?:[ -][A-Z][a-z]+)*\b/g;
const PERCENT = /\b\d+(?:\.\d+)?\s?(?:%|percent\b|percentage points?\b)/gi;
const MONEY = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:trillion|billion|million|thousand|[TBMK])\b)?/gi;
const WITH_UNIT = /\b\d[\d,]*(?:\.\d+)?[\s-]?(?:x|times|GW|MW|GB|TB|tokens?|parameters|params|hours?|minutes?|pages?|GPUs?|employees|users|subscribers|qubits|satellites)\b/gi;

function cleanName(raw: string): string | null {
  const words = raw.replace(/['’]s$/, '').replace(/[.,;:]+$/, '').split(/\s+/);
  let i = 0;
  while (i < words.length && LEADING_STOPWORDS.has(words[i].toLowerCase())) i++;
  const rest = words.slice(i);
  if (rest.length === 0 || !/[A-Za-z]/.test(rest.join(''))) return null;
  if (MONTHS.has(rest[0].toLowerCase())) return null;
  return rest.join(' ');
}

function normalizeFigure(raw: string): string {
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

/**
 * Named things a reader would notice twice: multi-word proper names, versioned products and
 * figures (money, percentages, quantities with units).
 */
export function extractNamedDetails(text: string): Set<string> {
  const out = new Set<string>();
  for (const match of text.match(CAPITALIZED_RUN) ?? []) {
    const name = cleanName(match);
    if (name && name.split(' ').length >= 2) out.add(name.toLowerCase());
  }
  for (const match of text.match(PRODUCT_WITH_VERSION) ?? []) {
    const name = cleanName(match);
    if (name && /\d/.test(name) && !/^\d+$/.test(name)) out.add(name.toLowerCase());
  }
  for (const pattern of [PERCENT, MONEY, WITH_UNIT]) {
    for (const match of text.match(pattern) ?? []) out.add(normalizeFigure(match));
  }
  return out;
}

export function extractFigures(text: string): Set<string> {
  const out = new Set<string>();
  for (const pattern of [PERCENT, MONEY, WITH_UNIT]) {
    for (const match of text.match(pattern) ?? []) out.add(normalizeFigure(match));
  }
  return out;
}

export interface TextSection {
  label: string;
  text: string;
}

export interface RepeatedDetail {
  detail: string;
  sections: string[];
}

/**
 * Details that occur in more than one section. A detail that is only the prefix of a longer
 * repeated detail in the same sections is reported once.
 */
export function repeatedDetails(sections: TextSection[]): RepeatedDetail[] {
  const where = new Map<string, Set<string>>();
  for (const section of sections) {
    for (const detail of extractNamedDetails(section.text)) {
      const owners = where.get(detail) ?? new Set<string>();
      owners.add(section.label);
      where.set(detail, owners);
    }
  }
  const repeats = [...where]
    .filter(([, owners]) => owners.size > 1)
    .map(([detail, owners]) => ({ detail, sections: [...owners] }));
  return repeats.filter(r =>
    !repeats.some(o => o !== r && o.detail.startsWith(`${r.detail} `) && r.sections.every(s => o.sections.includes(s)))
  );
}
