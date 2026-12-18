// Frozen verbatim copy of the regex extractor in src/lib/scraper/index.ts (commit 2667317) so the E3 baseline never drifts.
/* eslint-disable prefer-const */

/**
 * Extract article content from HTML
 */
export function extractArticleContent(html: string): {
  title?: string;
  content: string;
  excerpt?: string;
} {
  // Remove scripts, styles, and comments
  let cleanHtml = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<header[\s\S]*?<\/header>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '');

  // Extract title
  const titleMatch = cleanHtml.match(/<title[^>]*>([^<]+)<\/title>/i) ||
    cleanHtml.match(/<h1[^>]*>([^<]+)<\/h1>/i) ||
    cleanHtml.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : undefined;

  // Extract meta description for excerpt
  const metaDescMatch = cleanHtml.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i) ||
    cleanHtml.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
  const excerpt = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]).trim() : undefined;

  // Try to find main article content
  let content = '';

  // Look for article tag
  const articleMatch = cleanHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch) {
    content = articleMatch[1];
  } else {
    // Look for main tag
    const mainMatch = cleanHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
    if (mainMatch) {
      content = mainMatch[1];
    } else {
      // Look for common article content divs
      const contentPatterns = [
        /<div[^>]*class=["'][^"']*(?:article|content|post|entry|story)[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi,
        /<div[^>]*id=["'][^"']*(?:article|content|post|entry|story)[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi,
      ];

      for (const pattern of contentPatterns) {
        const matches = [...cleanHtml.matchAll(pattern)];
        if (matches.length > 0) {
          content = matches.map(m => m[1]).join('\n');
          break;
        }
      }
    }
  }

  // If no structured content found, extract from body
  if (!content) {
    const bodyMatch = cleanHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
      content = bodyMatch[1];
    } else {
      content = cleanHtml;
    }
  }

  // Convert to plain text
  content = htmlToText(content);

  // Limit content length
  if (content.length > 10000) {
    content = content.substring(0, 10000);
    const lastPeriod = content.lastIndexOf('.');
    if (lastPeriod > 8000) {
      content = content.substring(0, lastPeriod + 1);
    }
  }

  return { title, content, excerpt };
}

/**
 * Convert HTML to plain text
 */
function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/\s+/g, ' ')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .trim();
}

/**
 * Decode HTML entities
 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/');
}

