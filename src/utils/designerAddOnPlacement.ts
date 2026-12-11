import { normalizeSealWidthMm } from '../constants/productOptions';
import { getAddOnCenterX } from './addOnPositioning';
import { getDesignerValveError, type DesignerAddOnProduct } from './designerValvePlacement';
import { getAddOnGeometryError } from './validation';
import { getBottomSealYAcrossSpan, getPouchBottomHeatSealPaths } from './pouchBottomClearance';

const BOUNDARY_EPSILON_MM = 1e-6;

function getRoundHoleLimits(product: DesignerAddOnProduct) {
  const { width, height, addOnConfigs } = product;
  const seal = normalizeSealWidthMm(product.sealMarginMm);
  const radius = addOnConfigs.roundHangHole.diameter / 2;
  const bottomPaths = getPouchBottomHeatSealPaths(product, seal);
  return {
    minX: seal + radius,
    maxX: width - seal - radius,
    minY: seal + radius,
    maxY: (x: number) =>
      Math.min(height, getBottomSealYAcrossSpan(x - radius, x + radius, bottomPaths)) - radius,
  };
}

function roundHoleInsideSeals(product: DesignerAddOnProduct) {
  const { minX, maxX, minY, maxY } = getRoundHoleLimits(product);
  const x = getAddOnCenterX('roundHangHole', product.addOnConfigs, product.width);
  const { y } = product.addOnConfigs.roundHangHole;
  return (
    x >= minX - BOUNDARY_EPSILON_MM &&
    x <= maxX + BOUNDARY_EPSILON_MM &&
    y >= minY - BOUNDARY_EPSILON_MM &&
    y <= maxY(x) + BOUNDARY_EPSILON_MM
  );
}

const ROUND_HOLE_SEAL_ERROR = 'Keep the entire Round Hang Hole inside the seal lines.';

export function validateDesignerAddOns(product: DesignerAddOnProduct): string | null {
  const { addOns, addOnConfigs, width, height, type } = product;
  if (!addOns.length) {
    return null;
  }
  // Holes go through both faces. Compare back valves with the mirrored hole,
  // using front coordinates for the shared collision check.
  const { valve } = addOnConfigs;
  const geometryConfigs =
    valve.side === 'back' && valve.x !== undefined
      ? { ...addOnConfigs, valve: { ...valve, x: width - valve.x } }
      : addOnConfigs;
  const geometryError = getAddOnGeometryError(addOns, geometryConfigs, width, height, type);
  if (geometryError) {
    return geometryError;
  }
  if (addOns.includes('round_hang_hole') && !roundHoleInsideSeals(product)) {
    return ROUND_HOLE_SEAL_ERROR;
  }
  if (addOns.includes('tear_notch')) {
    if (
      (type === 'Stand-up Pouch' || type === 'Flat Bottom Pouch') &&
      addOns.includes('standard_zipper') &&
      addOnConfigs.tearNotch.y >= addOnConfigs.zipper.y
    ) {
      return 'Move the Tear Notch above the Standard Zipper.';
    }
  }
  return addOns.includes('valve') ? getDesignerValveError(product) : null;
}
