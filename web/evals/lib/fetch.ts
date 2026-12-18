import fs from 'fs';
import path from 'path';
import { OUT_DIR } from './report';

const HTML_CACHE = path.join(OUT_DIR, 'html-cache');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const HEADERS = {
  'User-Agent': UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.5',
};

export interface FetchedPage {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  html: string;
  error?: string;
  fromCache: boolean;
}

export function decodeTrackingUrl(url: string): string {
  const tldr = url.match(/\/CL0\/(https?:(?:%2F|\/){2}[^/]+)/i);
  if (tldr) return decodeURIComponent(tldr[1]);
  const substack = url.match(/substack\.com\/redirect\/2\/([A-Za-z0-9_-]+)/);
  if (substack) {
    try {
      const payload = JSON.parse(Buffer.from(substack[1], 'base64url').toString('utf8')) as { e?: string };
      if (payload.e) return payload.e;
    } catch {
      return url;
    }
  }
  return url;
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'invalid';
  }
}

async function fetchFollowing(url: string, maxRedirects = 8): Promise<{ res: Response; finalUrl: string }> {
  let current = url;
  for (let i = 0; i <= maxRedirects; i++) {
    const res = await fetch(current, { redirect: 'manual', headers: HEADERS, signal: AbortSignal.timeout(20_000) });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      current = new URL(location, current).href;
      continue;
    }
    return { res, finalUrl: current };
  }
  throw new Error('too many redirects');
}

export async function fetchPage(id: number, sourceUrl: string, refetch = false): Promise<FetchedPage> {
  const htmlFile = path.join(HTML_CACHE, `${id}.html`);
  const metaFile = path.join(HTML_CACHE, `${id}.meta.json`);
  if (!refetch && fs.existsSync(metaFile)) {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as Omit<FetchedPage, 'html' | 'fromCache'>;
    const html = fs.existsSync(htmlFile) ? fs.readFileSync(htmlFile, 'utf8') : '';
    return { ...meta, html, fromCache: true };
  }
  let page: FetchedPage;
  try {
    const { res, finalUrl } = await fetchFollowing(decodeTrackingUrl(sourceUrl));
    const html = await res.text();
    const contentType = res.headers.get('content-type') ?? '';
    const isHtml = contentType === '' || /html|xml/i.test(contentType);
    page = {
      ok: res.ok && isHtml && html.length > 0,
      status: res.status,
      finalUrl,
      html: isHtml ? html : '',
      error: res.ok ? (isHtml ? undefined : `non-html content-type ${contentType}`) : `HTTP ${res.status}`,
      fromCache: false,
    };
  } catch (err) {
    page = { ok: false, status: null, finalUrl: sourceUrl, html: '', error: err instanceof Error ? err.message : String(err), fromCache: false };
  }
  fs.mkdirSync(HTML_CACHE, { recursive: true });
  fs.writeFileSync(htmlFile, page.html);
  const meta = { ok: page.ok, status: page.status, finalUrl: page.finalUrl, error: page.error };
  fs.writeFileSync(metaFile, JSON.stringify(meta));
  return page;
}
