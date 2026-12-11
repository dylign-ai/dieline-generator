import type { AddOnType, ProductAddOnConfigs as AddOnConfigs, ProductType } from '../types';
import { getZipperHalfSpanMm, type ZipperAddOnType } from './zipperHalfSpan';

export type AddOnPositionTarget =
  | 'zipper'
  | 'tearNotch'
  | 'roundHangHole'
  | 'euroHangHole'
  | 'valve';

type AddOnBBox = { x1: number; y1: number; x2: number; y2: number };
export type TearNotchTrimEdge = 'left' | 'right' | 'top' | 'bottom';
export type StickPackTearNotchPoint = {
  x: number;
  y: number;
  edge: TearNotchTrimEdge;
};

export const TEAR_NOTCH_WIDTH_MM = 3;
const TEAR_NOTCH_RADIUS_MM = TEAR_NOTCH_WIDTH_MM / 2;
const TEAR_NOTCH_DEPTH_MM = 3;
function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function roundMm(value: number): number {
  return Number(value.toFixed(3));
}

export function getAddOnBBoxesForType(
  addon: AddOnType,
  configs: AddOnConfigs,
  width: number,
  productType: ProductType,
  height?: number,
): AddOnBBox[] {
  switch (addon) {
    case 'standard_zipper':
    case 'pocket_zipper':
    case 'powder_proof_zipper':
      return [getAddOnBBox('zipper', configs, width, productType, height, addon)];
    case 'tear_notch':
      if (productType === 'Stick Pack' && typeof height === 'number') {
        return getStickPackTearNotchPoints(configs, width, height).map(getStickPackTearNotchBBox);
      }
      return [
        {
          x1: 0,
          y1: configs.tearNotch.y - TEAR_NOTCH_RADIUS_MM,
          x2: TEAR_NOTCH_RADIUS_MM,
          y2: configs.tearNotch.y + TEAR_NOTCH_RADIUS_MM,
        },
        {
          x1: width - TEAR_NOTCH_RADIUS_MM,
          y1: configs.tearNotch.y - TEAR_NOTCH_RADIUS_MM,
          x2: width,
          y2: configs.tearNotch.y + TEAR_NOTCH_RADIUS_MM,
        },
      ];
    case 'round_hang_hole':
      return [getAddOnBBox('roundHangHole', configs, width, productType, height)];
    case 'euro_hang_hole':
      return [getAddOnBBox('euroHangHole', configs, width, productType, height)];
    case 'valve':
      return [getAddOnBBox('valve', configs, width, productType, height)];
    default:
      return [];
  }
}

export function snapStickPackTearNotchToTrimLine(
  x: number,
  y: number,
  panelWidthMm: number,
  panelHeightMm: number,
): StickPackTearNotchPoint {
  const clampedX = clamp(x, 0, panelWidthMm);
  const clampedY = clamp(y, 0, panelHeightMm);
  const edgeDistances: Array<{ edge: TearNotchTrimEdge; distance: number }> = [
    { edge: 'top', distance: clampedY },
    { edge: 'bottom', distance: panelHeightMm - clampedY },
  ];
  const nearestEdge = edgeDistances.reduce((nearest, next) =>
    next.distance < nearest.distance ? next : nearest,
  ).edge;

  return positionStickPackTearNotchOnEdge(
    nearestEdge,
    clampedX,
    clampedY,
    panelWidthMm,
    panelHeightMm,
  );
}

export function positionStickPackTearNotchOnEdge(
  edge: TearNotchTrimEdge,
  x: number,
  y: number,
  panelWidthMm: number,
  panelHeightMm: number,
): StickPackTearNotchPoint {
  if (edge === 'left' || edge === 'right') {
    edge = y <= panelHeightMm / 2 ? 'top' : 'bottom';
  }
  switch (edge) {
    case 'top':
      return {
        edge: 'top',
        x: roundMm(clamp(x, TEAR_NOTCH_RADIUS_MM, panelWidthMm - TEAR_NOTCH_RADIUS_MM)),
        y: 0,
      };
    case 'bottom':
      return {
        edge: 'bottom',
        x: roundMm(clamp(x, TEAR_NOTCH_RADIUS_MM, panelWidthMm - TEAR_NOTCH_RADIUS_MM)),
        y: roundMm(panelHeightMm),
      };
  }
}

export function getStickPackTearNotchPoint(
  configs: AddOnConfigs,
  panelWidthMm: number,
  panelHeightMm: number,
): StickPackTearNotchPoint {
  return snapStickPackTearNotchToTrimLine(
    configs.tearNotch.x ?? panelWidthMm / 2,
    configs.tearNotch.y,
    panelWidthMm,
    panelHeightMm,
  );
}

/** Open notch outline in millimetres, relative to the mouth's centre on the trim edge. */
export function getTearNotchOutline(edge: TearNotchTrimEdge) {
  const sideEdge = edge === 'left' || edge === 'right';
  const inward = edge === 'left' || edge === 'top' ? 1 : -1;
  const straightDepthMm = TEAR_NOTCH_DEPTH_MM - TEAR_NOTCH_RADIUS_MM;
  const point = (depth: number, across: number): readonly [number, number] =>
    sideEdge ? [depth * inward, across] : [across, depth * inward];

  return [
    point(0, -TEAR_NOTCH_RADIUS_MM),
    point(straightDepthMm, -TEAR_NOTCH_RADIUS_MM),
    point(TEAR_NOTCH_DEPTH_MM, 0),
    point(straightDepthMm, TEAR_NOTCH_RADIUS_MM),
    point(0, TEAR_NOTCH_RADIUS_MM),
  ] as const;
}

export function getStickPackTearNotchPoints(
  configs: AddOnConfigs,
  panelWidthMm: number,
  panelHeightMm: number,
): StickPackTearNotchPoint[] {
  const point = getStickPackTearNotchPoint(configs, panelWidthMm, panelHeightMm);
  if (!configs.tearNotch.bothEnds) {
    return [point];
  }
  return [
    { x: point.x, y: 0, edge: 'top' },
    { x: point.x, y: roundMm(panelHeightMm), edge: 'bottom' },
  ];
}

function getStickPackTearNotchBBox(point: StickPackTearNotchPoint): AddOnBBox {
  switch (point.edge) {
    case 'left':
      return {
        x1: 0,
        y1: point.y - TEAR_NOTCH_RADIUS_MM,
        x2: TEAR_NOTCH_RADIUS_MM,
        y2: point.y + TEAR_NOTCH_RADIUS_MM,
      };
    case 'right':
      return {
        x1: point.x - TEAR_NOTCH_RADIUS_MM,
        y1: point.y - TEAR_NOTCH_RADIUS_MM,
        x2: point.x,
        y2: point.y + TEAR_NOTCH_RADIUS_MM,
      };
    case 'top':
      return {
        x1: point.x - TEAR_NOTCH_RADIUS_MM,
        y1: 0,
        x2: point.x + TEAR_NOTCH_RADIUS_MM,
        y2: TEAR_NOTCH_RADIUS_MM,
      };
    case 'bottom':
      return {
        x1: point.x - TEAR_NOTCH_RADIUS_MM,
        y1: point.y - TEAR_NOTCH_RADIUS_MM,
        x2: point.x + TEAR_NOTCH_RADIUS_MM,
        y2: point.y,
      };
  }
}

export function getAddOnCenterX(
  target: Extract<AddOnPositionTarget, 'roundHangHole' | 'euroHangHole' | 'valve'>,
  configs: AddOnConfigs,
  panelWidthMm: number,
): number {
  return configs[target].x ?? panelWidthMm / 2;
}

export function getAddOnBBox(
  target: AddOnPositionTarget,
  configs: AddOnConfigs,
  panelWidthMm: number,
  productType: ProductType,
  panelHeightMm?: number,
  zipperType?: ZipperAddOnType,
): AddOnBBox {
  switch (target) {
    case 'zipper': {
      const halfSpan = getZipperHalfSpanMm(productType, zipperType);
      return {
        x1: 0,
        y1: configs.zipper.y - halfSpan,
        x2: panelWidthMm,
        y2: configs.zipper.y + halfSpan,
      };
    }
    case 'tearNotch':
      if (productType === 'Stick Pack' && typeof panelHeightMm === 'number') {
        return getStickPackTearNotchBBox(
          getStickPackTearNotchPoint(configs, panelWidthMm, panelHeightMm),
        );
      }
      return {
        x1: 0,
        y1: configs.tearNotch.y - TEAR_NOTCH_RADIUS_MM,
        x2: panelWidthMm,
        y2: configs.tearNotch.y + TEAR_NOTCH_RADIUS_MM,
      };
    case 'roundHangHole': {
      const radius = configs.roundHangHole.diameter / 2;
      const x = getAddOnCenterX('roundHangHole', configs, panelWidthMm);
      return {
        x1: x - radius,
        y1: configs.roundHangHole.y - radius,
        x2: x + radius,
        y2: configs.roundHangHole.y + radius,
      };
    }
    case 'euroHangHole': {
      const x = getAddOnCenterX('euroHangHole', configs, panelWidthMm);
      return {
        x1: x - configs.euroHangHole.width / 2,
        y1:
          configs.euroHangHole.y -
          configs.euroHangHole.totalHeight +
          configs.euroHangHole.baseHeight / 2,
        x2: x + configs.euroHangHole.width / 2,
        y2: configs.euroHangHole.y + configs.euroHangHole.baseHeight / 2,
      };
    }
    case 'valve': {
      const radius = configs.valve.diameter / 2;
      const x = getAddOnCenterX('valve', configs, panelWidthMm);
      return {
        x1: x - radius,
        y1: configs.valve.y - radius,
        x2: x + radius,
        y2: configs.valve.y + radius,
      };
    }
  }
}
