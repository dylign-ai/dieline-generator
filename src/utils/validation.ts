import type { AddOnType, ProductAddOnConfigs, ProductType } from '../types';
import { getAddOnBBoxesForType } from './addOnPositioning';
import { getAddOn } from './addOnLabels';

type BBox = { x1: number; y1: number; x2: number; y2: number };

export const ADD_ON_OVERLAP_TOLERANCE_MM = 0.1;

export const getAddOnBBoxes = (
  addon: AddOnType,
  configs: ProductAddOnConfigs,
  width: number,
  productType: ProductType,
  height?: number,
): BBox[] => getAddOnBBoxesForType(addon, configs, width, productType, height);

const doBBoxesOverlap = (b1: BBox, b2: BBox) => {
  const t = ADD_ON_OVERLAP_TOLERANCE_MM;
  return !(b1.x2 <= b2.x1 + t || b1.x1 >= b2.x2 - t || b1.y2 <= b2.y1 + t || b1.y1 >= b2.y2 - t);
};

export const getAddOnGeometryError = (
  activeAddOns: AddOnType[],
  configs: ProductAddOnConfigs,
  width: number,
  height: number,
  productType: ProductType,
): string | null => {
  const bboxes: Partial<Record<AddOnType, BBox[]>> = {};

  for (const addon of activeAddOns) {
    const addonBBoxes = getAddOnBBoxes(addon, configs, width, productType, height);
    if (addonBBoxes.length > 0) {
      for (const bbox of addonBBoxes) {
        if (bbox.x1 < 0 || bbox.x2 > width || bbox.y1 < 0 || bbox.y2 > height) {
          return `${getAddOn(addon).label} is outside the trim area.`;
        }
      }
      bboxes[addon] = addonBBoxes;
    }
  }

  for (let i = 0; i < activeAddOns.length; i++) {
    for (let j = i + 1; j < activeAddOns.length; j++) {
      const a1 = activeAddOns[i]!;
      const a2 = activeAddOns[j]!;
      const bboxes1 = bboxes[a1];
      const bboxes2 = bboxes[a2];

      if (bboxes1 && bboxes2) {
        for (const b1 of bboxes1) {
          for (const b2 of bboxes2) {
            if (doBBoxesOverlap(b1, b2)) {
              return `${getAddOn(a1).label} overlaps with ${getAddOn(a2).label}.`;
            }
          }
        }
      }
    }
  }

  return null;
};
