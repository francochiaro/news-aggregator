export default function Spinner({ className = 'size-4' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 rounded-full border-2 border-border-strong border-t-accent motion-safe:animate-spin ${className}`}
    />
  );
}
