import type { DielinePanelBounds } from './dielineLayout';

export type DielineTrimEdge = 'top' | 'right' | 'bottom' | 'left';
export type DielineTrimEdges = Record<DielineTrimEdge, boolean>;

export const ALL_DIELINE_TRIM_EDGES: DielineTrimEdges = {
  top: true,
  right: true,
  bottom: true,
  left: true,
};

const COORDINATE_EPSILON = 0.001;

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= COORDINATE_EPSILON;
}

function rangesOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return Math.min(a2, b2) - Math.max(a1, b1) > COORDINATE_EPSILON;
}

function hasNeighborOnLeft(panel: DielinePanelBounds, other: DielinePanelBounds): boolean {
  return nearlyEqual(other.x2, panel.x1) && rangesOverlap(other.y1, other.y2, panel.y1, panel.y2);
}

function hasNeighborAbove(panel: DielinePanelBounds, other: DielinePanelBounds): boolean {
  return nearlyEqual(other.y2, panel.y1) && rangesOverlap(other.x1, other.x2, panel.x1, panel.x2);
}

export function getVisibleTrimEdgesByPanelId(
  panels: readonly DielinePanelBounds[],
): Record<DielinePanelBounds['id'], DielineTrimEdges> {
  const visibleEdgesByPanelId = {} as Record<DielinePanelBounds['id'], DielineTrimEdges>;

  for (const panel of panels) {
    visibleEdgesByPanelId[panel.id] = { ...ALL_DIELINE_TRIM_EDGES };
  }

  for (const panel of panels) {
    for (const other of panels) {
      if (panel.id === other.id) {
        continue;
      }

      if (hasNeighborOnLeft(panel, other)) {
        visibleEdgesByPanelId[panel.id].left = false;
      }

      if (hasNeighborAbove(panel, other)) {
        visibleEdgesByPanelId[panel.id].top = false;
      }
    }
  }

  return visibleEdgesByPanelId;
}
