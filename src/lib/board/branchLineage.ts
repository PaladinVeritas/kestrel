import { BoardEdge, BoardManualLink, BoardNode, TrailStep } from '@/types/search';

export interface BranchLineageResult {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
  manualLinkIds: Set<string>;
}

/**
 * Computes full upstream + downstream investigative branch lineage for a focused
 * node without flooding unrelated branches.
 */
export function computeBranchLineage(
  focusId: string,
  nodes: BoardNode[],
  edges: BoardEdge[],
  manualLinks: BoardManualLink[],
): BranchLineageResult {
  const nodeIds = new Set<string>([focusId]);
  const edgeIds = new Set<string>();
  const manualLinkIds = new Set<string>();

  const nodeById = new Map<string, BoardNode>();
  for (const n of nodes) nodeById.set(n.id, n);

  const includeEdge = (edge: BoardEdge) => {
    edgeIds.add(edge.id);
    nodeIds.add(edge.fromId);
    nodeIds.add(edge.toId);
  };

  // Recursively follow downstream child hops spawned via trail edges
  const expandChildHopsFrom = (initialSources: string[]) => {
    const queue = [...initialSources];
    const visitedSources = new Set<string>(initialSources);
    const expandedStepIds = new Set<string>();

    while (queue.length > 0) {
      const srcId = queue.shift()!;
      for (const edge of edges) {
        if (edge.kind !== 'trail' || edge.fromId !== srcId) continue;
        includeEdge(edge);
        const childInq = nodeById.get(edge.toId);
        if (!childInq) continue;

        if (!expandedStepIds.has(childInq.stepId)) {
          expandedStepIds.add(childInq.stepId);
          for (const n of nodes) {
            if (n.stepId === childInq.stepId) {
              nodeIds.add(n.id);
              if (!visitedSources.has(n.id)) {
                visitedSources.add(n.id);
                queue.push(n.id);
              }
            }
          }
          for (const se of edges) {
            if (se.stepId === childInq.stepId && se.kind !== 'cross_hop') {
              includeEdge(se);
            }
          }
        }
      }
    }
  };

  const focusNode = nodeById.get(focusId);

  if (focusNode) {
    if (focusNode.type === 'inquiry') {
      // Full hop cluster + direct parent trail origin + all descendant hops.
      // Only the hierarchy is drawn: every bridge thread at once is a tangle,
      // so those appear when a source, bridge or record is focused.
      for (const n of nodes) {
        if (n.stepId === focusNode.stepId) nodeIds.add(n.id);
      }
      // Cards hung straight off the inquiry: sources, or thread heads in Threads.
      const underInquiry = new Set(
        edges
          .filter((e) => e.kind === 'inquiry_source' && e.fromId === focusNode.id)
          .map((e) => e.toId),
      );
      for (const e of edges) {
        if (
          e.stepId === focusNode.stepId &&
          (e.kind === 'inquiry_source' ||
            e.kind === 'source_record' ||
            (e.kind === 'entity_record' && underInquiry.has(e.fromId)) ||
            (e.kind === 'record_link' && e.structural))
        ) {
          includeEdge(e);
        } else if (e.kind === 'trail' && e.toId === focusNode.id) {
          includeEdge(e);
        }
      }
      expandChildHopsFrom(Array.from(nodeIds));
    } else if (focusNode.type === 'source') {
      const entityIds = new Set<string>();
      const recordIds = new Set<string>();

      for (const e of edges) {
        if (e.stepId !== focusNode.stepId) continue;
        if (e.kind === 'inquiry_source' && e.toId === focusNode.id) {
          includeEdge(e);
        } else if (e.kind === 'source_entity' && e.fromId === focusNode.id) {
          includeEdge(e);
          entityIds.add(e.toId);
        } else if (e.kind === 'source_record' && e.fromId === focusNode.id) {
          includeEdge(e);
          recordIds.add(e.toId);
        }
      }

      for (const e of edges) {
        if (
          e.stepId === focusNode.stepId &&
          e.kind === 'entity_record' &&
          entityIds.has(e.fromId) &&
          recordIds.has(e.toId)
        ) {
          includeEdge(e);
        }
      }

      expandChildHopsFrom([focusNode.id, ...entityIds, ...recordIds]);
    } else if (focusNode.type === 'entity') {
      const sourceIds = new Set<string>();
      const recordIds = new Set<string>();
      const crossEntities = new Set<string>();

      for (const e of edges) {
        if (e.kind === 'cross_hop' && (e.fromId === focusNode.id || e.toId === focusNode.id)) {
          includeEdge(e);
          crossEntities.add(e.fromId === focusNode.id ? e.toId : e.fromId);
          continue;
        }
        // Matrix and Timeline merge a name across hops, so its records can sit in other hops.
        if (e.kind === 'entity_record' && e.fromId === focusNode.id) {
          includeEdge(e);
          recordIds.add(e.toId);
          continue;
        }
        if (e.stepId !== focusNode.stepId) continue;
        if (e.kind === 'inquiry_source' && e.toId === focusNode.id) {
          includeEdge(e);
        } else if (e.kind === 'source_entity' && e.toId === focusNode.id) {
          includeEdge(e);
          sourceIds.add(e.fromId);
        }
      }

      for (const e of edges) {
        if (e.stepId !== focusNode.stepId) continue;
        if (e.kind === 'inquiry_source' && sourceIds.has(e.toId)) {
          includeEdge(e);
        } else if (
          e.kind === 'source_record' &&
          sourceIds.has(e.fromId) &&
          recordIds.has(e.toId)
        ) {
          includeEdge(e);
        }
      }

      expandChildHopsFrom([focusNode.id, ...crossEntities, ...recordIds]);
    } else if (focusNode.type === 'record') {
      const sourceIds = new Set<string>();
      const entityIds = new Set<string>();

      for (const e of edges) {
        const touches = e.fromId === focusNode.id || e.toId === focusNode.id;
        // Direct links to other records, in this hop or another one.
        if ((e.kind === 'record_link' || e.kind === 'cross_hop') && touches) {
          includeEdge(e);
          continue;
        }
        if (e.kind === 'entity_record' && e.toId === focusNode.id) {
          includeEdge(e);
          entityIds.add(e.fromId);
          continue;
        }
        if (e.stepId !== focusNode.stepId) continue;
        if (e.kind === 'source_record' && e.toId === focusNode.id) {
          includeEdge(e);
          sourceIds.add(e.fromId);
        }
      }

      for (const e of edges) {
        if (e.kind === 'entity_record' && entityIds.has(e.fromId)) {
          // One step along the trail: the other records sharing this record's names.
          includeEdge(e);
          continue;
        }
        if (e.stepId !== focusNode.stepId) continue;
        if (e.kind === 'inquiry_source' && sourceIds.has(e.toId)) {
          includeEdge(e);
        } else if (
          e.kind === 'source_entity' &&
          sourceIds.has(e.fromId) &&
          entityIds.has(e.toId)
        ) {
          includeEdge(e);
        }
      }

      expandChildHopsFrom([focusNode.id]);
    }
  }

  // Always include manual analyst links touching the focus node
  for (const ml of manualLinks) {
    if (ml.fromId === focusId || ml.toId === focusId) {
      manualLinkIds.add(ml.id);
      nodeIds.add(ml.fromId);
      nodeIds.add(ml.toId);
    }
  }

  return { nodeIds, edgeIds, manualLinkIds };
}

/** The step plus every step branched from it, transitively. */
export function collectDescendantStepIds(
  stepId: string,
  trail: TrailStep[],
): Set<string> {
  const ids = new Set<string>([stepId]);
  let added = true;
  while (added) {
    added = false;
    for (const s of trail) {
      if (s.parentStepId && ids.has(s.parentStepId) && !ids.has(s.id)) {
        ids.add(s.id);
        added = true;
      }
    }
  }
  return ids;
}
