/** NijaTask wordmark: "Nija" in ink, "Task" in the primary colour */
export function Wordmark({ className = 'text-xl' }: { className?: string }) {
  return (
    <span className={`font-bold tracking-[-0.02em] text-ink ${className}`}>
      Nija<span className="text-primary-ink">Task</span>
    </span>
  );
}
