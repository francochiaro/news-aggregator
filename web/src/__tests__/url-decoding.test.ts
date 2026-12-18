import {
  canonicalizeUrl,
  decodeTrackingUrl,
  needsNetworkResolution,
  normalizeUrl,
} from '../lib/parsers/canonicalize';
import { isJunkCandidate } from '../lib/parsers/junk';
import { newsletterFromUrl } from '../lib/parsers/newsletters';

const SUFFIX_A = '/1/0100019aaaaaaaaa-11111111-2222-3333-4444-555555555555-000000/c3ludGhldGljLXNpZ25hdHVyZQ=400';
const SUFFIX_B = '/3/0100019bbbbbbbbb-66666666-7777-8888-9999-000000000000-000000/b3RoZXItc2lnbmF0dXJl=451';

function tldr(encodedTarget: string, suffix = SUFFIX_A, protocol = 'https'): string {
  return `${protocol}://tracking.tldrnewsletter.com/CL0/${encodedTarget}${suffix}`;
}

function substackRedirect2(target: string): string {
  const payload = Buffer.from(JSON.stringify({ e: target, p: '1', s: '2', sub: 'link-redirect' }))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `https://substack.com/redirect/2/${payload}.c3ludGhldGljLXNpZw?j=c3ludGhldGlj`;
}

describe('Tracking URL decoding (E2)', () => {
  it('decodes a real-format TL;DR /CL0/ link with an unencoded scheme colon', () => {
    const url = tldr('https:%2F%2Fexample.com%2Fposts%2Fhello-world%3Futm_source=tldrai');
    expect(decodeTrackingUrl(url)).toBe('https://example.com/posts/hello-world?utm_source=tldrai');
    expect(normalizeUrl(url)).toBe('https://example.com/posts/hello-world');
  });

  it('decodes encoded query separators inside the TL;DR target', () => {
    const url = tldr('https:%2F%2Fexample.com%2Fpricing%3Fplan=pro%26utm_medium=newsletter%26utm_source=tldr');
    expect(normalizeUrl(url)).toBe('https://example.com/pricing?plan=pro');
  });

  it('strips the per-recipient suffix so two recipients map to the same story', () => {
    const target = 'https:%2F%2Fexample.com%2Fstory';
    const a = tldr(target, SUFFIX_A);
    const b = tldr(target, SUFFIX_B, 'http');
    expect(decodeTrackingUrl(a)).toBe('https://example.com/story');
    expect(decodeTrackingUrl(b)).toBe('https://example.com/story');
    expect(normalizeUrl(a)).toBe(normalizeUrl(b));
  });

  it('decodes TL;DR links whose target is itself a TL;DR short link but leaves it for network resolution', () => {
    const url = tldr('https:%2F%2Flinks.tldrnewsletter.com%2FAbC123');
    const decoded = decodeTrackingUrl(url);
    expect(decoded).toBe('https://links.tldrnewsletter.com/AbC123');
    expect(needsNetworkResolution(decoded)).toBe(true);
  });

  it('decodes Substack /redirect/2/ links from their signed payload', () => {
    const url = substackRedirect2('https://example.com/essay?utm_source=substack&utm_medium=email');
    expect(decodeTrackingUrl(url)).toBe('https://example.com/essay?utm_source=substack&utm_medium=email');
    expect(normalizeUrl(url)).toBe('https://example.com/essay');
    expect(needsNetworkResolution(url)).toBe(false);
  });

  it('leaves opaque Substack /redirect/<uuid> links for resolution at scrape time', () => {
    const url = 'https://substack.com/redirect/00000000-1111-2222-3333-444444444444?j=c3ludGhldGlj';
    expect(decodeTrackingUrl(url)).toBe(url);
    expect(needsNetworkResolution(url)).toBe(true);
  });

  it('leaves 6pages click trackers for resolution at scrape time', () => {
    const url = 'http://url0000.6pages.com/ss/c/u001.c3ludGhldGljLXBheWxvYWQ/abc/def';
    expect(decodeTrackingUrl(url)).toBe(url);
    expect(needsNetworkResolution(url)).toBe(true);
  });

  it('returns already-direct URLs unchanged apart from canonicalization', () => {
    const url = 'https://Example.com/a/b/?utm_campaign=x&id=7#section';
    expect(decodeTrackingUrl(url)).toBe(url);
    expect(needsNetworkResolution(url)).toBe(false);
    expect(normalizeUrl(url)).toBe(canonicalizeUrl(url));
    expect(normalizeUrl(url)).toBe('https://example.com/a/b?id=7');
  });

  it('still resolves generic ?url= redirect parameters', () => {
    expect(decodeTrackingUrl('https://redirect.example.net/out?url=https%3A%2F%2Fexample.com%2Fx')).toBe('https://example.com/x');
  });

  it('infers the newsletter from tracking hosts', () => {
    expect(newsletterFromUrl(tldr('https:%2F%2Fexample.com%2Fstory'))).toBe('TL;DR');
    expect(newsletterFromUrl(substackRedirect2('https://example.com/essay'))).toBe('Not Boring');
    expect(newsletterFromUrl('http://url0000.6pages.com/ss/c/u001.abc')).toBe('6pages');
    expect(newsletterFromUrl('')).toBe('The Batch');
    expect(newsletterFromUrl('https://example.com/direct')).toBeNull();
  });
});

describe('isJunkCandidate', () => {
  const footer = (title: string, target: string) =>
    isJunkCandidate({ title, url: tldr(target), summary: '', newsletter: 'TL;DR' });

  it('flags newsletter footer and referral links', () => {
    expect(footer('advertise with us', 'https:%2F%2Fadvertise.tldr.tech%2F')).toBe(true);
    expect(footer('create your own role', 'https:%2F%2Fjobs.ashbyhq.com%2Ftldr.tech%2Fabc')).toBe(true);
    expect(footer('Track your referrals here.', 'https:%2F%2Fhub.sparklp.co%2Fsub_000%2F1')).toBe(true);
    expect(footer('Manage your subscriptions', 'https:%2F%2Ftldr.tech%2Fai%2Fmanage')).toBe(true);
    expect(footer("Inc.'s Best Bootstrapped businesses", 'https:%2F%2Fwww.linkedin.com%2Ffeed%2Fupdate%2Furn:li:activity:1')).toBe(true);
  });

  it('flags Substack chrome links', () => {
    for (const title of ['Unsubscribe', 'Subscribe here', 'Restack', 'READ IN APP', 'Comment', 'Share']) {
      expect(isJunkCandidate({ title, url: 'https://substack.com/redirect/00000000-1111-2222-3333-444444444444', newsletter: 'Not Boring' })).toBe(true);
    }
  });

  it('flags TL;DR sponsor copy that has no reading time', () => {
    expect(isJunkCandidate({
      title: 'Microsoft Azure',
      url: tldr('https:%2F%2Flinks.tldrnewsletter.com%2FAbC123'),
      summary: 'brings together infrastructure, data, and AI across one platform.',
      readingTime: null,
    })).toBe(true);
    expect(isJunkCandidate({
      title: 'Start training for free →',
      url: tldr('https:%2F%2Fexample.com%2Fsignup'),
      summary: '🚀 Headlines & Launches',
    })).toBe(true);
  });

  it('keeps real stories, including tagged TL;DR items and stories hosted on LinkedIn or Substack', () => {
    expect(isJunkCandidate({
      title: 'Example Labs ships a new open model',
      url: tldr('https:%2F%2Fexample.com%2Fnews'),
      summary: 'Example Labs released an open-weight model with a 1M context window.',
      readingTime: '4 min read',
    })).toBe(false);
    expect(isJunkCandidate({
      title: 'example-tool (GitHub Repo)',
      url: tldr('https:%2F%2Fgithub.com%2Fexample%2Ftool'),
      summary: 'example-tool is a CLI for inspecting traces.',
      readingTime: null,
    })).toBe(false);
    expect(isJunkCandidate({
      title: 'Example Robotics raises $200M for lab automation',
      url: tldr('https:%2F%2Fwww.linkedin.com%2Ffeed%2Fupdate%2Furn:li:activity:2'),
      summary: 'Example Robotics announced a Series B.',
      readingTime: '1 min read',
    })).toBe(false);
    expect(isJunkCandidate({
      title: 'Why batteries are getting cheaper',
      url: 'https://example.substack.com/p/why-batteries',
      newsletter: 'Not Boring',
    })).toBe(false);
  });
});
