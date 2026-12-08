import type { LucideIcon } from 'lucide-react';
import {
  Archive,
  AtSign,
  BookOpen,
  Building2,
  Compass,
  Database,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  History,
  Landmark,
  Layers,
  MessageSquare,
  Network,
  Newspaper,
  Radar,
  Scale,
  ScrollText,
  Search,
  Shield,
  UserCheck,
} from 'lucide-react';
import type { SourceId, SourceTier, WorkspaceModeId } from '@/types/search';

export const MODE_ICON: Record<WorkspaceModeId, LucideIcon> = {
  general: Compass,
  osint: Radar,
  foia: Landmark,
  forensics: History,
};

export const TIER_ICON: Record<SourceTier, LucideIcon> = {
  primary: Landmark,
  archive: Archive,
  scholarship: GraduationCap,
  community: MessageSquare,
  open_web: Globe,
};

export const TIER_SHORT_LABEL: Record<SourceTier, string> = {
  primary: 'Primary',
  archive: 'Rare Archive',
  scholarship: 'Scholarship',
  community: 'Community',
  open_web: 'Deep Web',
};

export const SOURCE_ICON: Record<SourceId, LucideIcon> = {
  documentcloud: FileText,
  federal_register: Landmark,
  propublica: FileText,
  sec_edgar: Building2,
  courtlistener: Scale,
  littlesis: Network,
  gleif: Shield,
  domain_osint: Globe,
  internet_archive: Archive,
  wikipedia: BookOpen,
  open_library: BookOpen,
  wikisource: ScrollText,
  wikidata: Database,
  openalex: GraduationCap,
  crossref: Layers,
  orcid: UserCheck,
  hackernews: Flame,
  reddit: MessageSquare,
  stackexchange: MessageSquare,
  public_handles: AtSign,
  free_web: Search,
  google_news: Newspaper,
  gdelt: Newspaper,
  wiby: Compass,
  wayback: History,
};
