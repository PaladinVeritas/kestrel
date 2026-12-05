import type { LinkReason } from '@/lib/board/linkReason';

/** Renders an excerpt with the matched entity name marked; plain text only, never HTML. */
export function LinkExcerpt({
  reason,
  className,
  markClassName,
}: {
  reason: LinkReason;
  className?: string;
  markClassName: string;
}) {
  const { excerpt, matchStart, matchEnd } = reason;
  return (
    <span className={className}>
      {excerpt.slice(0, matchStart)}
      {matchEnd > matchStart && (
        <mark className={markClassName}>{excerpt.slice(matchStart, matchEnd)}</mark>
      )}
      {excerpt.slice(matchEnd)}
    </span>
  );
}
