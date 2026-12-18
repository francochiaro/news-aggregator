import Skeleton from '@/components/ui/Skeleton';

export function ReportHeaderSkeleton() {
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between" aria-hidden="true">
      <div>
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-9 w-72 max-w-full" />
        <Skeleton className="mt-3 h-4 w-48" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-10 w-60 max-w-full" />
        <Skeleton className="h-10 w-32" />
        <Skeleton className="h-10 w-36" />
      </div>
    </div>
  );
}

export function ReportBodySkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[10.5rem_minmax(0,1fr)] lg:gap-12" aria-hidden="true">
      <div className="hidden space-y-3 lg:block">
        <Skeleton className="h-3 w-20" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-4 w-28" />
        ))}
      </div>
      <div className="space-y-12">
        <div className="max-w-[68ch] space-y-3">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-11/12" />
          <Skeleton className="h-5 w-2/3" />
        </div>
        <div className="space-y-8">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="grid gap-6 sm:grid-cols-[3rem_minmax(0,1fr)]">
              <Skeleton className="h-8 w-10" />
              <div className="space-y-3">
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-16 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
