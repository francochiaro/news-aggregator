import { ArticleCandidate } from './types';

/**
 * Common tracking parameters to remove from URLs.
 */
const TRACKING_PARAMS = [
  // UTM parameters
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'utm_cid',
  // Mailchimp
  'mc_cid',
  'mc_eid',
  // Generic tracking
  'ref',
  'ref_src',
  'ref_url',
  'referrer',
  // Social
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'msclkid',
  'twclid',
  // Newsletter specific
  'email',
  'subscriber_id',
  'mkt_tok',
  's', // generic tracking param
  'source',
  'campaign',
  // Analytics
  '_ga',
  '_gl',
  '_hsenc',
  '_hsmi',
  'hsa_acc',
  'hsa_cam',
  'hsa_grp',
  'hsa_ad',
  'hsa_src',
  'hsa_tgt',
  'hsa_kw',
  'hsa_mt',
  'hsa_net',
  'hsa_ver',
];

/**
 * Canonicalize a URL by removing tracking parameters and normalizing format.
 *
 * Steps:
 * 1. Parse the URL
 * 2. Normalize protocol to https (upgrade http)
 * 3. Normalize hostname to lowercase
 * 4. Remove tracking parameters
 * 5. Remove URL fragments (hash)
 * 6. Sort remaining query parameters for consistency
 *
 * @param url The URL to canonicalize
 * @returns The canonical URL, or the original if parsing fails
 */
export function canonicalizeUrl(url: string): string {
  if (!url) return url;

  try {
    const parsed = new URL(url);

    // Normalize protocol (upgrade http to https)
    parsed.protocol = 'https:';

    // Normalize hostname to lowercase
    parsed.hostname = parsed.hostname.toLowerCase();

    // Remove tracking parameters
    const paramsToDelete: string[] = [];
    parsed.searchParams.forEach((_, key) => {
      const lowerKey = key.toLowerCase();
      if (
        TRACKING_PARAMS.includes(lowerKey) ||
        lowerKey.startsWith('utm_') ||
        lowerKey.startsWith('mc_') ||
        lowerKey.startsWith('hsa_')
      ) {
        paramsToDelete.push(key);
      }
    });

    for (const param of paramsToDelete) {
      parsed.searchParams.delete(param);
    }

    // Sort remaining parameters for consistency
    parsed.searchParams.sort();

    // Remove fragment (hash) - it's usually not significant for article identity
    parsed.hash = '';

    // Remove trailing slash from pathname (normalize)
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }

    return parsed.toString();
  } catch {
    // If URL parsing fails, return original
    console.warn(`[Canonicalize] Failed to parse URL: ${url}`);
    return url;
  }
}

const TLDR_TRACKING_HOSTS = new Set(['tracking.tldrnewsletter.com']);

const NETWORK_ONLY_TRACKERS: { host: RegExp; path?: RegExp }[] = [
  { host: /^links\.tldrnewsletter\.com$/ },
  { host: /^(www\.)?substack\.com$/, path: /^\/redirect\/(?!2\/)/ },
  { host: /^url\d*\.6pages\.com$/ },
  { host: /\.deeplearning\.ai$/, path: /^\/e3t\// },
  { host: /\.list-manage\.com$/ },
  { host: /^click\.convertkit-mail\d*\.com$/ },
];

const REDIRECT_PARAMS = ['url', 'redirect', 'target', 'destination', 'goto', 'link'];

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = decodeURIComponent(
      Array.from(atob(padded), c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    );
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

// TL;DR (Amazon SES) links look like /CL0/<target with %2F-encoded slashes>/<n>/<message id>/<sig>;
// the target ends at the first literal slash, everything after it is per-recipient.
function decodeTldrTracking(parsed: URL, raw: string): string | null {
  if (!TLDR_TRACKING_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const marker = raw.indexOf('/CL0/');
  if (marker === -1) return null;
  const rest = raw.slice(marker + '/CL0/'.length);
  const slash = rest.indexOf('/');
  const encodedTarget = slash === -1 ? rest : rest.slice(0, slash);
  const target = safeDecode(encodedTarget);
  return /^https?:\/\//i.test(target) ? target : null;
}

function decodeSubstackRedirect(parsed: URL): string | null {
  if (!/(^|\.)substack\.com$/i.test(parsed.hostname)) return null;
  const match = parsed.pathname.match(/^\/redirect\/2\/([^/?.]+)/);
  if (!match) return null;
  const payload = decodeBase64UrlJson(match[1]);
  const target = payload?.e;
  return typeof target === 'string' && /^https?:\/\//i.test(target) ? target : null;
}

function decodeRedirectParam(parsed: URL): string | null {
  for (const param of REDIRECT_PARAMS) {
    const value = parsed.searchParams.get(param);
    if (value && /^https?:\/\//i.test(value)) {
      return value;
    }
  }
  return null;
}

/**
 * Decode a newsletter tracking URL to its destination without any network access.
 * Handles TL;DR /CL0/ links, Substack /redirect/2/ links and generic ?url= redirects.
 * Opaque trackers (see needsNetworkResolution) are returned unchanged.
 */
export function decodeTrackingUrl(url: string): string {
  if (!url) return url;

  let current = url.trim();
  for (let depth = 0; depth < 3; depth++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return current;
    }

    const next =
      decodeTldrTracking(parsed, current) ??
      decodeSubstackRedirect(parsed) ??
      decodeRedirectParam(parsed);

    if (!next || next === current) return current;
    current = next;
  }
  return current;
}

/**
 * Whether the URL is an opaque click tracker that can only be resolved by following redirects.
 */
export function needsNetworkResolution(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return NETWORK_ONLY_TRACKERS.some(t => t.host.test(host) && (!t.path || t.path.test(parsed.pathname)));
  } catch {
    return false;
  }
}

/**
 * Resolve tracking redirect URLs to their final destination (offline decode only).
 */
export function resolveTrackingUrl(url: string): string {
  return decodeTrackingUrl(url);
}

/**
 * Full URL normalization: resolve tracking redirects then canonicalize.
 *
 * @param url The URL to normalize
 * @returns The normalized canonical URL
 */
export function normalizeUrl(url: string): string {
  if (!url) return url;

  // First resolve any tracking redirects
  const resolved = resolveTrackingUrl(url);

  // Then canonicalize
  return canonicalizeUrl(resolved);
}

/**
 * Deduplicate article candidates by canonical URL.
 * When duplicates are found, prefer:
 * 1. Non-inferred titles over inferred
 * 2. Longer titles (more descriptive)
 * 3. Candidates with content over those without
 *
 * @param candidates The candidates to deduplicate
 * @returns Deduplicated candidates
 */
export function deduplicateCandidatesByUrl(candidates: ArticleCandidate[]): ArticleCandidate[] {
  const urlMap = new Map<string, ArticleCandidate>();

  for (const candidate of candidates) {
    // Skip inline candidates without URLs
    if (!candidate.url) {
      // For inline content, use title as a rough dedup key
      const key = `inline:${candidate.title.toLowerCase().trim()}`;
      if (!urlMap.has(key)) {
        urlMap.set(key, candidate);
      }
      continue;
    }

    const canonicalUrl = normalizeUrl(candidate.url);

    if (!urlMap.has(canonicalUrl)) {
      urlMap.set(canonicalUrl, candidate);
    } else {
      // Compare and keep the better candidate
      const existing = urlMap.get(canonicalUrl)!;
      if (isBetterCandidate(candidate, existing)) {
        urlMap.set(canonicalUrl, candidate);
      }
    }
  }

  return Array.from(urlMap.values());
}

/**
 * Determine if candidate A is "better" than candidate B.
 */
function isBetterCandidate(a: ArticleCandidate, b: ArticleCandidate): boolean {
  // Prefer non-inferred titles
  if (!a.title_inferred && b.title_inferred) return true;
  if (a.title_inferred && !b.title_inferred) return false;

  // Prefer candidates with content
  if (a.content && !b.content) return true;
  if (!a.content && b.content) return false;

  // Prefer longer (more descriptive) titles
  if (a.title.length > b.title.length) return true;

  // Prefer longer summaries
  if (a.summary.length > b.summary.length) return true;

  return false;
}

/**
 * Add canonical_url field to candidates.
 * Returns new array with canonical URLs populated.
 */
export function addCanonicalUrls(candidates: ArticleCandidate[]): (ArticleCandidate & { canonical_url?: string })[] {
  return candidates.map(candidate => ({
    ...candidate,
    canonical_url: candidate.url ? normalizeUrl(candidate.url) : undefined,
  }));
}
