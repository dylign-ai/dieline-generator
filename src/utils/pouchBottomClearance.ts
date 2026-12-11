import type { ProductConfig } from '../types';
import { getStandUpBottomHeatSeal, type DielinePoint } from './standUpBottomHeatSeal';

type PouchShape = Pick<ProductConfig, 'type' | 'width' | 'height' | 'bottomGusset' | 'sealType'>;
type SealPath = DielinePoint[];
type CeilingLine = { from: DielinePoint; to: DielinePoint };
const CURVE_TOLERANCE_MM = 0.00025;

export function getPouchBottomHeatSealPaths(product: PouchShape, seal: number): SealPath[] {
  const { width, height, bottomGusset, sealType } = product;
  const straightPath = [
    { x: seal, y: height - seal },
    { x: width - seal, y: height - seal },
  ];
  if (product.type !== 'Stand-up Pouch') {
    return [straightPath];
  }
  const { straight, curve, diagonals } = getStandUpBottomHeatSeal(
    width,
    height,
    seal,
    bottomGusset,
    sealType ?? 'uBottom',
  );
  const paths = straight ? [straightPath] : [];
  if (curve) {
    // Sample the drawn quadratic to better than the precision of position inputs.
    const sag = (curve.control.y - curve.from.y) / 2;
    const steps = Math.max(2, 2 * Math.ceil(Math.sqrt(Math.abs(sag) / CURVE_TOLERANCE_MM) / 2));
    paths.push(
      Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return {
          x: curve.from.x + (curve.to.x - curve.from.x) * t,
          y: curve.from.y + 4 * sag * t * (1 - t),
        };
      }),
    );
  } else {
    // The two inner diagonals bound the fill area. The outer pair meets the trim.
    for (const { from, to } of diagonals.slice(1, 3)) {
      paths.push(from.x <= to.x ? [from, to] : [to, from]);
    }
  }
  return paths;
}

function upperCircleY({ x: cx, y }: DielinePoint, x: number, radius: number) {
  const dx = x - cx;
  return Math.abs(dx) <= radius ? y - Math.sqrt(Math.max(0, radius ** 2 - dx ** 2)) : Infinity;
}

function upperOffset(from: DielinePoint, to: DielinePoint, radius: number) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const dx = radius * Math.sin(angle);
  const dy = -radius * Math.cos(angle);
  return {
    angle,
    from: { x: from.x + dx, y: from.y + dy },
    to: { x: to.x + dx, y: to.y + dy },
  };
}

function lineY({ from, to }: CeilingLine, x: number) {
  return from.x === to.x
    ? Math.min(from.y, to.y)
    : from.y + ((x - from.x) * (to.y - from.y)) / (to.x - from.x);
}

/** Shallowest inner seal point across the width of a rectangular footprint. */
export function getBottomSealYAcrossSpan(minX: number, maxX: number, paths: SealPath[]) {
  let ceiling = Infinity;
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1]!;
      const to = path[i]!;
      const left = Math.max(minX, from.x);
      const right = Math.min(maxX, to.x);
      if (left <= right) {
        const line = { from, to };
        ceiling = Math.min(ceiling, lineY(line, left), lineY(line, right));
      }
    }
  }
  return ceiling;
}

/** Largest center Y on the pocket side of the seal at the required clearance. */
export function getBottomClearanceCeiling(x: number, paths: SealPath[], radius: number) {
  let ceiling = Infinity;
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1]!;
      const to = path[i]!;
      const offset = upperOffset(from, to, radius);
      const limit =
        x < offset.from.x
          ? upperCircleY(from, x, radius)
          : x > offset.to.x
            ? upperCircleY(to, x, radius)
            : lineY(offset, x);
      ceiling = Math.min(ceiling, limit);
    }
  }
  return ceiling;
}

/** Straight pieces of the offset boundary for finding the nearest legal point. */
