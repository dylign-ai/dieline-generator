import { DIELINE_PADDING } from '../constants/uiConstants';
import type { PouchPanelId, ProductType, RollstockFormat } from '../types';
import { getFlatBottomPouchPanels } from './flatBottomPouchDieline';
import { getStickPackPanels } from './stickPackDieline';
import { getStickPackBackSealMm } from './stickPackSeals';
import { getThreeSideSealBagPanels } from './threeSideSealBagDieline';

export interface DielinePanelBounds {
  id: PouchPanelId;
  label: string;
  backgroundPanel: PouchPanelId;
  x: number;
  y: number;
  width: number;
  height: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
}

export function getDielinePanels({
  productType,
  width,
  height,
  gusset,
  rollstockFormat,
}: {
  productType: ProductType;
  width: number;
  height: number;
  gusset: number;
  rollstockFormat?: RollstockFormat | undefined;
}): DielinePanelBounds[] {
  if (productType === 'Flat Pouch') {
    return getThreeSideSealBagPanels({ width, height });
  }
  if (productType === 'Stick Pack') {
    return getStickPackPanels({
      width,
      height,
      sealWidthMm: getStickPackBackSealMm(width, rollstockFormat),
    });
  }
  if (productType === 'Flat Bottom Pouch') {
    return getFlatBottomPouchPanels({ width, height, gusset });
  }
  const origin = DIELINE_PADDING;
  const panels = [
    { id: 'front', label: 'FRONT', x: origin, y: origin, height },
    { id: 'back', label: 'BACK', x: origin + width, y: origin, height },
    { id: 'gusset', label: 'GUSSET', x: origin, y: origin + height, height: gusset },
  ] as const;
  return panels.map((panel) => ({
    ...panel,
    width,
    backgroundPanel: panel.id,
    x1: panel.x,
    y1: panel.y,
    x2: panel.x + width,
    y2: panel.y + panel.height,
    cx: panel.x + width / 2,
    cy: panel.y + panel.height / 2,
  }));
}
