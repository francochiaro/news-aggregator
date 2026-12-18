import { findRepetitions } from '../lib/ai/report';
import { extractNamedDetails, repeatedDetails } from '../lib/ai/repetition';

const baseDraft = {
  brief: 'Labs pushed agents further into everyday software while regulators looked for leverage.',
  topStories: [
    {
      key: 's1',
      headline: 'Example Labs ships a faster coding agent',
      summary: 'Example Labs released Widget Pro 2, which it says completes tasks 5x faster and costs $20 per month.',
      whyItMatters: 'Cheaper agents widen the market beyond large teams.',
    },
    {
      key: 's2',
      headline: 'Regulators propose an agent registry',
      summary: 'The Digital Agency proposed that agents over 10 GB of weights be registered.',
      whyItMatters: 'Registration would add compliance work for open-model publishers.',
    },
  ],
  signals: [{ key: 'g1', text: 'A startup raised $12 million to audit agent behaviour.' }],
  watchNext: [{ trend: 'Agent pricing keeps falling', evidence: 'Two labs cut prices for coding agents.' }],
};

describe('repetition detection', () => {
  it('extracts multi-word names, versioned products and figures', () => {
    const details = extractNamedDetails('Example Labs released Widget Pro 2 at $20 and 5x faster with 30% fewer errors.');
    expect([...details]).toEqual(expect.arrayContaining(['example labs', 'widget pro 2', '$20', '5x', '30%']));
  });

  it('reports nothing for a draft where every detail lives in one item', () => {
    expect(findRepetitions(baseDraft)).toEqual([]);
  });

  it('flags a figure or product repeated in another item', () => {
    const draft = {
      ...baseDraft,
      signals: [{ key: 'g1', text: 'Widget Pro 2 also costs $20 per month for teams.' }],
    };
    const violations = findRepetitions(draft);
    expect(violations.some(v => v.includes('widget pro 2'))).toBe(true);
    expect(violations.some(v => v.includes('$20'))).toBe(true);
  });

  it('flags figures the brief repeats from an item', () => {
    const draft = { ...baseDraft, brief: 'A $12 million round and cheaper agents marked the week.' };
    expect(findRepetitions(draft)).toEqual([expect.stringContaining('brief repeats the figure "$12m"')]);
  });

  it('reports a shorter name only once when a longer repeated name covers it', () => {
    const repeats = repeatedDetails([
      { label: 'a', text: 'Example Labs Research announced it.' },
      { label: 'b', text: 'Example Labs Research disagreed.' },
    ]);
    expect(repeats.map(r => r.detail)).toEqual(['example labs research']);
  });
});
