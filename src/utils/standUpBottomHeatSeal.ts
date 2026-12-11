import type { SealType } from '../types';

export type DielinePoint = { x: number; y: number };
export type DielineSegment = { from: DielinePoint; to: DielinePoint };

/** The two diagonals at each corner show the width of the heat seal. */
export function getAngledBottomRayPairs(width: number, seal: number, run: number) {
  const clampX = (x: number) => Math.min(width, Math.max(0, x));
  return [
    [0, clampX(run)],
    [seal, clampX(seal + run)],
    [width - seal, clampX(width - seal - run)],
    [width, clampX(width - run)],
  ] as const;
}

export function controlYForQuadraticMidpoint(endpointY: number, midpointY: number): number {
  return 2 * midpointY - endpointY;
}

/** Bottom seal guides in millimetres, relative to the front or back trim. */
export function getStandUpBottomHeatSeal(
  width: number,
  height: number,
  seal: number,
  gusset: number,
  sealType: SealType,
) {
  const foldY = height - gusset / 2;
  const bottomY = height - seal;
  const straight: DielineSegment | null =
    sealType === 'plowBottom'
      ? null
      : { from: { x: seal, y: bottomY }, to: { x: width - seal, y: bottomY } };
  const curve =
    sealType === 'uBottom'
      ? {
          from: { x: seal, y: foldY },
          control: { x: width / 2, y: controlYForQuadraticMidpoint(foldY, bottomY) },
          to: { x: width - seal, y: foldY },
        }
      : null;
  const diagonals = curve
    ? []
    : getAngledBottomRayPairs(width, seal, gusset / 2).map(([fromX, toX]) => ({
        from: { x: fromX, y: foldY },
        to: { x: toX, y: height },
      }));
  return { straight, curve, diagonals };
}
