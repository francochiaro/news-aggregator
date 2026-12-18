'use client';

import { useEffect, useState } from 'react';

const READING_LINE = '-35% 0px -64% 0px';

/**
 * Tracks which section crosses a thin reading line at ~35% of the viewport. The last section of a page often
 * cannot scroll that high, so an optional end sentinel marks it active once the bottom of the content is visible.
 */
export function useScrollSpy(ids: string[], endSentinelId?: string): [string | null, (id: string) => void] {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join('|');

  useEffect(() => {
    const sectionIds = key ? key.split('|') : [];
    if (sectionIds.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const lineObserver = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((entry) => entry.isIntersecting);
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: READING_LINE },
    );
    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) lineObserver.observe(el);
    });

    const sentinel = endSentinelId ? document.getElementById(endSentinelId) : null;
    const endObserver = sentinel
      ? new IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting)) setActive(sectionIds[sectionIds.length - 1]);
        })
      : null;
    if (sentinel && endObserver) endObserver.observe(sentinel);

    return () => {
      lineObserver.disconnect();
      endObserver?.disconnect();
    };
  }, [key, endSentinelId]);

  return [active, setActive];
}
