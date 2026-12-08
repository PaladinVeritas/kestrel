export type SearchLens = 'all' | 'osint' | 'primary' | 'deep';

export type WorkspaceModeId = 'general' | 'osint' | 'foia' | 'forensics';

export type AiProviderId =
  | 'openrouter'
  | 'openai'
  | 'deepseek'
  | 'groq'
  | 'nanogpt'
  | 'custom';

export type SweepSpeedMode = 'fast' | 'thorough';

export type SourceTier = 'primary' | 'community' | 'archive' | 'scholarship' | 'open_web';

export type FreeWebProvider =
  | 'tavily'
  | 'brave'
  | 'serper'
  | 'searxng'
  | 'none';

export type SourceId =
  | 'free_web'
  | 'wiby'
  | 'wikipedia'
  | 'internet_archive'
  | 'open_library'
  | 'wikisource'
  | 'documentcloud'
  | 'federal_register'
  | 'propublica'
  | 'sec_edgar'
  | 'openalex'
  | 'crossref'
  | 'gdelt'
  | 'wayback'
  | 'courtlistener'
  | 'littlesis'
  | 'gleif'
  | 'domain_osint'
  | 'reddit'
  | 'hackernews'
  | 'stackexchange'
  | 'public_handles'
  | 'wikidata'
  | 'orcid'
  | 'google_news';

export interface SearchRecord {
  id: string;
  title: string;
  url: string;
  sourceId: SourceId;
  sourceName: string;
  tier: SourceTier;
  lens: SearchLens;
  date?: string;
  snippet: string;
  authors: string[];
  tags: string[];
  rawEntities: string[];
  metadata?: Record<string, string | number>;
  relevanceScore?: number;
  matchReasons?: string[];
}

/** Where a source ran: the server or the visitor's browser. */
export type ExecutionOrigin = 'browser' | 'server';

export interface SourceStatus {
  sourceId: SourceId;
  sourceName: string;
  tier: SourceTier;
  status: 'ok' | 'empty' | 'error' | 'skipped';
  count: number;
  durationMs: number;
  message?: string;
  executionOrigin?: ExecutionOrigin;
  /** Ran out of the sweep budget (recorded as skipped). */
  timedOut?: boolean;
  /** Served from a cache, not a live request. */
  cached?: boolean;
  /** A task's own remark (e.g. which custom sources failed); kept when the merge rewrites message. */
  note?: string;
}

export interface WaybackSnapshot {
  timestamp: string;
  date?: string;
  archiveUrl: string;
  mimeType: string;
  statusCode: string;
}

export interface WaybackUrlLookupResult {
  targetUrl: string;
  snapshots: WaybackSnapshot[];
  calendarUrl: string;
  throttled?: boolean;
  message?: string;
}

export type BridgeEntityKind = 'person_or_org' | 'concept' | 'location' | 'date';

export interface BridgeEntity {
  id: string;
  name: string;
  normalized: string;
  kind: BridgeEntityKind;
  recordIds: string[];
  sourceIds: SourceId[];
  sourceCount: number;
  score: number;
  /** Surnames and acronyms that were folded into this name. */
  aliases?: string[];
  inCaseFile?: boolean;
  caseNames?: string[];
}

/**
 * identifier: same DOI, EIN/CIK, @handle, email or mentioned domain.
 * citation: one record names the other's host or exact title.
 * entity: a shared bridge entity (alias-folded names included).
 */
export type LinkReasonKind = 'identifier' | 'citation' | 'entity';

export interface ConnectionReason {
  kind: LinkReasonKind;
  value: string;
}

export interface ConnectionEdge {
  from: string;
  to: string;
  weight: number;
  sharedEntities: string[];
  /** Absent on graphs saved before typed links existed. */
  reasons?: ConnectionReason[];
  strength?: number;
}

export interface ConnectionGraph {
  entities: BridgeEntity[];
  edges: ConnectionEdge[];
}

export type FactCheckVerdict = 'corroborated' | 'mixed' | 'lore_only' | 'insufficient';

export interface FactCheckItem {
  claim: string;
  verdict: FactCheckVerdict;
  explanation: string;
  citationIndices: number[];
}

export interface HiddenConnection {
  label: string;
  insight: string;
  citationIndices: number[];
}

export interface RabbitHole {
  title: string;
  query: string;
  reason: string;
  recommendedLens: SearchLens;
}

export interface QueryPlan {
  originalPrompt: string;
  coreQuery: string;
  esotericQuery: string;
  primaryQuery: string;
  angles: string[];
  usedAi: boolean;
}

export interface DeepLink {
  id: string;
  name: string;
  category: 'osint' | 'esoteric' | 'foia' | 'legal' | 'archive';
  description: string;
  url: string;
}

export interface InvestigationSynthesis {
  brief: string;
  factChecks: FactCheckItem[];
  hiddenConnections: HiddenConnection[];
  rabbitHoles: RabbitHole[];
  modelUsed: string;
}

export interface DeterministicDigest {
  headline: string;
  summary: string;
  corroborationScore: 'high' | 'moderate' | 'sparse';
  mode: WorkspaceModeId;
  tierBreakdown: Array<{
    tier: SourceTier;
    label: string;
    count: number;
    sources: string[];
  }>;
  dateSpan?: {
    earliest: string;
    latest: string;
    datedCount: number;
  };
  topBridges: Array<{
    id: string;
    name: string;
    kind: BridgeEntityKind;
    sourceCount: number;
    recordCount: number;
    recordIds: string[];
  }>;
  modeInsights: Array<{
    label: string;
    value: string;
    tone: 'neutral' | 'primary' | 'amber' | 'violet';
  }>;
}

export interface InvestigationResponse {
  queryPlan: QueryPlan;
  records: SearchRecord[];
  sourceStatuses: SourceStatus[];
  graph: ConnectionGraph;
  synthesis?: InvestigationSynthesis;
  deterministicDigest?: DeterministicDigest;
  workspaceMode?: WorkspaceModeId;
  deterministicRabbitHoles: RabbitHole[];
  deepLinks: DeepLink[];
  warnings: string[];
  filteredOutCount?: number;
  precisionNote?: string;
  serverRawCounts?: Partial<Record<SourceId, number>>;
  synthesisPending?: boolean;
  timing?: {
    totalMs: number;
    plannerMs: number;
    sweepMs: number;
    cacheHits: number;
    speedMode?: SweepSpeedMode;
    cachedResponse?: boolean;
    clientHandledCount?: number;
  };
  generatedAt: string;
}

export interface PinnedItem {
  id: string;
  type: 'record' | 'entity';
  title: string;
  url?: string;
  sourceName?: string;
  tier?: SourceTier;
  snippet?: string;
  date?: string;
  note?: string;
  pinnedAt: string;
}

export interface CaseFile {
  id: string;
  name: string;
  description: string;
  notes: string;
  items: PinnedItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  aiProvider?: AiProviderId;
  aiBaseUrl?: string;
  nanogptApiKey: string;
  nanogptModel: string;
  freeWebProvider: FreeWebProvider;
  freeWebApiKey: string;
  searxngUrl: string;
  courtlistenerToken: string;
  useAiPlanner: boolean;
  useAiSynthesis: boolean;
  deepSocialDork?: boolean;
  sweepSpeed?: SweepSpeedMode;
  clientDirectFetch?: boolean;
  enabledSources: Record<SourceId, boolean>;
}

export interface TrailStep {
  id: string;
  prompt: string;
  lens: SearchLens;
  label: string;
  response: InvestigationResponse;
  parentStepId?: string;
  spawnedFromNodeId?: string;
  spawnedFromLabel?: string;
}

export type BoardNodeType = 'inquiry' | 'source' | 'source_leaf' | 'entity' | 'record';
export type PodDirection = 'top' | 'right' | 'bottom' | 'left';
export type ConstellationDepth = 'icons' | 'sources' | 'stars';
export type WorkspaceSheetTab = 'files' | 'timeline' | 'brief' | 'vaults';
export type WorkspaceSheetSize = 'full' | 'peek';
/** Which leads Files and Timeline show: all deduplicated leads across hops, or only Orbit-placed leads. */
export type AddonScope = 'all' | 'placed';

export interface TierPodSource {
  sourceId: SourceId;
  sourceName: string;
  count: number;
  placedCount: number;
}

export interface TierPodQuietSource {
  sourceId: SourceId;
  sourceName: string;
  reason: 'empty' | 'error' | 'filtered';
}

export interface WorthPullingChip {
  id: string;
  kind: 'entity' | 'identifier';
  entityId?: string;
  /** Record IDs matching this chip (used when kind === 'identifier'). */
  recordIds?: string[];
  label: string;
  title: string;
}

export interface BoardNode {
  id: string;
  stepId: string;
  type: BoardNodeType;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  tier?: SourceTier;
  sourceId?: SourceId;
  entity?: BridgeEntity;
  record?: SearchRecord;
  recordIndex?: number;
  count?: number;
  clusterIndex: number;
  /** Hops (0-based) that found this card when merged across hops. */
  hopIndexes?: number[];
  /** Orbit Tier Medallion: active sources grouped under this tier. */
  podSources?: TierPodSource[];
  /** Orbit Tier Medallion: sources in this tier that returned zero usable leads. */
  podQuietSources?: TierPodQuietSource[];
  /** Outward quadrant direction of this tier medallion, source leaf, or placed lead. */
  podDirection?: PodDirection;
  /** Orbit Tier Medallion: whether its directional source leaves are currently collapsed. */
  podCollapsed?: boolean;
  /** Orbit Source Leaf: parent Tier Medallion node id. */
  parentPodId?: string;
  /** Orbit Source Leaf: count of leads from this source currently placed on the board. */
  placedCount?: number;
  /** Orbit Inquiry Hub: entities/identifiers corroborated across 2+ sources. */
  worthPulling?: WorthPullingChip[];
}

export type BoardEdgeKind =
  | 'inquiry_source'
  | 'tier_source'
  | 'source_record'
  | 'entity_record'
  | 'trail';

export interface BoardEdge {
  id: string;
  fromId: string;
  toId: string;
  kind: BoardEdgeKind;
  color: string;
  stepId: string;
  label?: string;
  /** Drawn at rest, not only when a card is focused. Set by the layout. */
  structural?: boolean;
  /** Drives focus and lineage only without rendering a visible edge. */
  hidden?: boolean;
}

export interface BoardZone {
  id: string;
  stepId?: string;
  title: string;
  subtitle?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  clusterIndex?: number;
  kind: 'hop';
  /** Orbit hop ring, relative to the zone's top-left corner. */
  ring?: {
    cx: number;
    cy: number;
    r: number;
    /** Ring 2 (Source orbs) radius when depth includes sources. */
    r2?: number;
    /** Ring 3 (first Lead Star arc) radius when depth includes stars. */
    r3?: number;
    /** Summary of tiers that returned zero hits across all their sources. */
    emptyTiersSummary?: string;
  };
}

export interface BoardLayoutData {
  nodes: BoardNode[];
  edges: BoardEdge[];
  zones: BoardZone[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface BoardNoteCard {
  id: string;
  text: string;
  x: number;
  y: number;
  color: 'slate' | 'amber' | 'teal' | 'violet';
  createdAt: string;
}

export interface BoardManualLink {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
}

/** A lead the user put on the Orbit board; x/y are where it was placed. */
export interface BoardPlacedLead {
  stepId: string;
  recordId: string;
  x: number;
  y: number;
}

export interface BoardSyncPayload {
  type: 'trail_update' | 'cases_update';
  senderId: string;
  trail?: TrailStep[];
  activeStepIndex?: number;
  timestamp: number;
}

export interface NanoGptModelInfo {
  id: string;
  name?: string;
  owned_by?: string;
}
