export function BrandMark({ className = "size-10 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" aria-hidden>
        <path fill="#ffae14" d="M2 10 20 0l18 10-8 4.5L20 9 10 14.5l20 11V20l8-4.5V30l-8 4.5L2 19Z" />
        <path fill="currentColor" d="m2 23 25 13-7 4L2 30zm12-8.5 6-3.3 7.5 4v7Z" />
      </svg>
  );
}
