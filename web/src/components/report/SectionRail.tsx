'use client';

export interface RailSection {
  id: string;
  label: string;
  count?: number;
}

interface SectionRailProps {
  sections: RailSection[];
  active: string | null;
  onSelect: (id: string) => void;
}

export function SectionRail({ sections, active, onSelect }: SectionRailProps) {
  return (
    <nav aria-label="Report sections" className="sticky top-24 hidden lg:block" data-testid="section-rail">
      <p className="mb-3 px-3 text-xs font-semibold tracking-wide text-muted uppercase">On this page</p>
      <ul className="space-y-0.5 border-l border-border">
        {sections.map((section) => {
          const isActive = section.id === active;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                onClick={() => onSelect(section.id)}
                aria-current={isActive ? 'location' : undefined}
                className={`-ml-px flex items-center justify-between gap-2 border-l-2 py-1.5 pr-2 pl-3 text-sm transition-colors ${
                  isActive
                    ? 'border-accent font-medium text-fg'
                    : 'border-transparent text-muted hover:border-border-strong hover:text-fg'
                }`}
              >
                {section.label}
                {section.count !== undefined && (
                  <span className="text-xs text-muted tabular-nums">{section.count}</span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SectionTabs({ sections, active, onSelect }: SectionRailProps) {
  return (
    <nav
      aria-label="Report sections"
      data-testid="section-tabs"
      className="sticky top-14 z-30 -mx-4 border-b border-border bg-canvas/85 backdrop-blur-md sm:-mx-6 lg:hidden"
    >
      <ul className="flex gap-1.5 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
        {sections.map((section) => {
          const isActive = section.id === active;
          return (
            <li key={section.id} className="shrink-0">
              <a
                href={`#${section.id}`}
                onClick={() => onSelect(section.id)}
                aria-current={isActive ? 'location' : undefined}
                className={`flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-transparent bg-fg font-medium text-canvas'
                    : 'border-border bg-surface text-fg-2 hover:text-fg'
                }`}
              >
                {section.label}
                {section.count !== undefined && (
                  <span className={`text-xs tabular-nums ${isActive ? 'text-canvas/70' : 'text-muted'}`}>{section.count}</span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
