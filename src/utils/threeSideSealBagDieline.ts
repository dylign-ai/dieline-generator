// Flat Pouch (三边封袋) flat dieline layout. Self-contained: a flat bag
// is just a front and a back panel laid out side by side — no gusset, no bottom.
// Kept separate from the pouch layout in `dielineLayout.ts` so the two never
// share branching logic.

import { DIELINE_PADDING } from '../constants/uiConstants';
import type { DielinePanelBounds } from './dielineLayout';

interface ThreeSideSealBagLayoutInput {
  width: number;
  height: number;
}

export function getThreeSideSealBagPanels({
  width,
  height,
}: ThreeSideSealBagLayoutInput): DielinePanelBounds[] {
  const panels = [
    {
      id: 'front' as const,
      label: 'FRONT',
      backgroundPanel: 'front' as const,
      x: DIELINE_PADDING,
      y: DIELINE_PADDING,
      width,
      height,
    },
    {
      id: 'back' as const,
      label: 'BACK',
      backgroundPanel: 'back' as const,
      x: DIELINE_PADDING + width,
      y: DIELINE_PADDING,
      width,
      height,
    },
  ];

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
