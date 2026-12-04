import { AtSign, Globe, UserSearch } from 'lucide-react';
import type { OsintTarget } from '@/lib/osintDetect';

export const OSINT_KIND_LABEL: Record<OsintTarget['kind'], string> = {
  domain: 'Domain',
  person: 'Person',
  handle: 'Handle',
};

export function OsintTargetIcon({
  kind,
  className,
}: {
  kind: OsintTarget['kind'];
  className: string;
}) {
  const Icon = kind === 'domain' ? Globe : kind === 'person' ? UserSearch : AtSign;
  return <Icon className={className} />;
}
