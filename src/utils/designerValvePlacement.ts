import { normalizeSealWidthMm } from '../constants/productOptions';
import type { ProductConfig } from '../types';
import { getAddOnCenterX } from './addOnPositioning';
import { formatInchFractionFromMm } from './inchFractions';
import { getBottomClearanceCeiling, getPouchBottomHeatSealPaths } from './pouchBottomClearance';
import type { DielinePoint } from './standUpBottomHeatSeal';
import { getZipperHalfSpanMm, isZipperAddOn } from './zipperHalfSpan';

export type DesignerAddOnProduct = Pick<
  ProductConfig,
  | 'type'
  | 'width'
  | 'height'
  | 'sealMarginMm'
  | 'bottomGusset'
  | 'sealType'
  | 'addOns'
  | 'addOnConfigs'
>;

const MAX_DEPTH_MM = 290;
const ZIPPER_GAP_MM = 5;
const EPSILON_MM = 1e-6;

function getValveRules(product: DesignerAddOnProduct) {
  const { addOns, addOnConfigs, type } = product;
  const zipper = addOns.find(isZipperAddOn);
  const sameFace = (addOnConfigs.zipper.side ?? 'front') === (addOnConfigs.valve.side ?? 'front');
  const seal = normalizeSealWidthMm(product.sealMarginMm);
  return {
    seal,
    radius: addOnConfigs.valve.diameter / 2,
    sealGap: zipper === 'pocket_zipper' ? (sameFace ? 25 : 10) : zipper ? 0 : 45,
    strictSealGap: zipper === 'pocket_zipper',
    bottomGap: type === 'Stand-up Pouch' ? 25 : 15,
    bottomPaths: getPouchBottomHeatSealPaths(product, seal),
    zipperBottom: zipper ? addOnConfigs.zipper.y + getZipperHalfSpanMm(type, zipper) : null,
  };
}

type ValveRules = ReturnType<typeof getValveRules>;

function distanceLabel(mm: number) {
  return `${formatInchFractionFromMm(mm, 16)} in (${mm} mm)`;
}

function getValveError(
  product: DesignerAddOnProduct,
  { x, y }: DielinePoint,
  rules: ValveRules,
): string | null {
  const { seal, radius, sealGap, strictSealGap, bottomGap, bottomPaths, zipperBottom } = rules;
  const sealClearance = Math.min(x - seal, product.width - seal - x, y - seal) - radius;
  if (
    strictSealGap ? sealClearance <= sealGap + EPSILON_MM : sealClearance < sealGap - EPSILON_MM
  ) {
    if (sealGap === 0) {
      return 'Keep the entire valve inside the seal lines.';
    }
    const minimum = strictSealGap ? 'more than' : 'at least';
    return `Keep the edge of the valve ${minimum} ${distanceLabel(sealGap)} from the inner side and top seal lines.`;
  }
  if (y >= MAX_DEPTH_MM) {
    return `Keep the center of the valve less than ${distanceLabel(MAX_DEPTH_MM)} from the top edge.`;
  }
  if (zipperBottom !== null && y - radius - zipperBottom <= ZIPPER_GAP_MM + EPSILON_MM) {
    return `Keep the valve edge more than ${distanceLabel(ZIPPER_GAP_MM)} below the zipper.`;
  }
  if (y >= getBottomClearanceCeiling(x, bottomPaths, radius + bottomGap) - EPSILON_MM) {
    return `Keep the edge of the valve more than ${distanceLabel(bottomGap)} from the inner bottom seal line.`;
  }
  return null;
}

export function getDesignerValveError(product: DesignerAddOnProduct): string | null {
  return getValveError(product, getValveCenter(product), getValveRules(product));
}

function getValveCenter(product: DesignerAddOnProduct): DielinePoint {
  return {
    x: getAddOnCenterX('valve', product.addOnConfigs, product.width),
    y: product.addOnConfigs.valve.y,
  };
}
