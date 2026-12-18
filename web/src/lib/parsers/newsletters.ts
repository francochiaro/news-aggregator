import { decodeTrackingUrl } from './canonicalize';

const LABELS: Record<string, string> = {
  tldr: 'TL;DR',
  notboring: 'Not Boring',
  '6pages': '6pages',
  thebatch: 'The Batch',
};

export function newsletterLabel(source: string): string {
  return LABELS[source] ?? source;
}

/**
 * Newsletter label inferred from a stored source URL, or null when the URL points straight at a
 * publisher (the caller has to infer it from neighbouring rows of the same email).
 */
export function newsletterFromUrl(url: string | null | undefined): string | null {
  if (!url) return LABELS.thebatch;
  const candidates = [url, decodeTrackingUrl(url)];
  for (const candidate of candidates) {
    let host: string;
    try {
      host = new URL(candidate).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (host === 'tracking.tldrnewsletter.com' || host === 'links.tldrnewsletter.com' || /(^|\.)tldr\.tech$/.test(host)) {
      return LABELS.tldr;
    }
    if (/(^|\.)substack\.com$/.test(host) || /(^|\.)notboring\.co$/.test(host)) return LABELS.notboring;
    if (/(^|\.)6pages\.com$/.test(host)) return LABELS['6pages'];
    if (/(^|\.)deeplearning\.ai$/.test(host)) return LABELS.thebatch;
  }
  return null;
}
