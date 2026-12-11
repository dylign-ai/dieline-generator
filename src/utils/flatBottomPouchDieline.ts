// Flat Bottom Pouch flat dieline layout. Self-contained from `dielineLayout.ts` so
// five-side panel geometry stays in one place; 3-side remaps side-gusset labels /
// designability in `dielineLayout.ts`.

import { DIELINE_PADDING } from '../constants/uiConstants';
import type { ProductType } from '../types';
import type { DielinePanelBounds } from './dielineLayout';

interface FlatBottomPouchLayoutInput {
  width: number;
  height: number;
  gusset: number;
}

function finalizePanels(
  panels: Array<{
    id: DielinePanelBounds['id'];
    label: string;
    backgroundPanel: DielinePanelBounds['backgroundPanel'];
    x: number;
    y: number;
    width: number;
    height: number;
  }>,
): DielinePanelBounds[] {
  return panels.map((panel) => ({
    ...panel,
    x1: panel.x,
    y1: panel.y,
    x2: panel.x + panel.width,
    y2: panel.y + panel.height,
    cx: panel.x + panel.width / 2,
    cy: panel.y + panel.height / 2,
  }));
}

export function getFlatBottomPouchPanels({
  width,
  height,
  gusset,
}: FlatBottomPouchLayoutInput): DielinePanelBounds[] {
  return finalizePanels([
    {
      id: 'leftGusset',
      label: 'LEFT GUSSET',
      backgroundPanel: 'leftGusset',
      x: DIELINE_PADDING,
      y: DIELINE_PADDING,
      width: gusset,
      height,
    },
    {
      id: 'front',
      label: 'FRONT',
      backgroundPanel: 'front',
      x: DIELINE_PADDING + gusset,
      y: DIELINE_PADDING,
      width,
      height,
    },
    {
      id: 'rightGusset',
      label: 'RIGHT GUSSET',
      backgroundPanel: 'rightGusset',
      x: DIELINE_PADDING + gusset + width,
      y: DIELINE_PADDING,
      width: gusset,
      height,
    },
    {
      id: 'back',
      label: 'BACK',
      backgroundPanel: 'back',
      x: DIELINE_PADDING + gusset * 2 + width,
      y: DIELINE_PADDING,
      width,
      height,
    },
    {
      id: 'bottom',
      label: 'BOTTOM',
      backgroundPanel: 'bottom',
      x: DIELINE_PADDING + gusset,
      y: DIELINE_PADDING + height,
      width,
      height: gusset,
    },
  ]);
}

/** Visible panels shared by the dieline renderer and artwork registration. */
function withPanelBounds(
  panel: DielinePanelBounds,
  updates: Partial<Pick<DielinePanelBounds, 'x' | 'y' | 'width' | 'height'>>,
): DielinePanelBounds {
  const next = {
    ...panel,
    ...updates,
  };

  return {
    ...next,
    x1: next.x,
    y1: next.y,
    x2: next.x + next.width,
    y2: next.y + next.height,
    cx: next.x + next.width / 2,
    cy: next.y + next.height / 2,
  };
}

export function getRenderedDielinePanels(
  panels: DielinePanelBounds[],
  {
    productType,
    hasStandardZipper,
    standardZipperY,
    gussetTopY,
  }: {
    productType?: ProductType;
    hasStandardZipper: boolean;
    standardZipperY: number;
    gussetTopY?: number | undefined;
  },
): DielinePanelBounds[] {
  if (productType !== 'Flat Bottom Pouch' || !hasStandardZipper) {
    return panels;
  }

  return panels.map((panel) => {
    if (panel.id !== 'leftGusset' && panel.id !== 'rightGusset') {
      return panel;
    }

    // A measured gusset cut can differ from the zipper center. Keep legacy
    // center-aligned cuts when no independent measurement is supplied.
    const topOffset = Math.min(panel.height, Math.max(0, gussetTopY ?? standardZipperY));
    return withPanelBounds(panel, {
      y: panel.y + topOffset,
      height: panel.height - topOffset,
    });
  });
}
