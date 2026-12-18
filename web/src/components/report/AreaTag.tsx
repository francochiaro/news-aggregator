import type { ReportArea } from '@/lib/ai/report-types';
import { AREA_DOT, AREA_LABELS } from './types';

export default function AreaTag({ area }: { area: ReportArea }) {
  const label = AREA_LABELS[area] ?? area;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-medium text-fg-2">
      <span aria-hidden="true" className={`size-1.5 rounded-full ${AREA_DOT[area] ?? 'bg-muted'}`} />
      {label}
    </span>
  );
}
