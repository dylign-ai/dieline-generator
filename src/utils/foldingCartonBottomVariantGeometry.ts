/**
 * 底部变体合成工具：在 double_tuck 母版上替换底面轮廓，并重算 bleed / folds。
 * Snap Lock 与 Auto Lock 刀模都通过 composeFoldingCartonBottomVariant 接入。
 */
import type { FoldingCartonFaceId } from '../types';
import {
  dlistBounds,
  dlistToOutline,
  dlistToPath,
  getFoldingCartonFaceLabel,
  isFoldingCartonFaceInteractive,
  type FoldingCartonFaceLocalBounds,
  type FoldingCartonMotherGeometry,
  type FoldingCartonToolGeometry,
  type FoldingCartonToolPiece,
  type MotherFace,
  type MotherPathCommand,
} from './foldingCartonDielineData';

const EPSILON = 0.0001;

/** 母版 double_tuck 原始底面 ID；变体合成时会被新底替换掉。 */
export const ORIGINAL_BOTTOM_FACE_IDS = new Set<FoldingCartonFaceId>(['FB2', 'FB1', 'FRB', 'FLB']);

export interface FoldingCartonBottomHinge {
  left: number;
  right: number;
  y: number;
}

export interface FoldingCartonBottomVariant {
  faces: readonly MotherFace[];
  cuts: readonly MotherPathCommand[];
  folds: FoldingCartonMotherGeometry['folds'];
  labels: Partial<Record<FoldingCartonFaceId, string>>;
  outerBleedPath: string;
}

export function getMotherFace(
  mother: FoldingCartonMotherGeometry,
  id: FoldingCartonFaceId,
): MotherFace {
  const face = mother.faces.find((candidate) => candidate.id === id);
  if (!face) {
    throw new Error(`Missing folding-carton face: ${id}`);
  }
  return face;
}

export function getHorizontalBottomHinge(
  mother: FoldingCartonMotherGeometry,
  faceId: FoldingCartonFaceId,
): FoldingCartonBottomHinge {
  const bounds = dlistBounds(getMotherFace(mother, faceId).dlist);
  const candidates = mother.folds.filter(([x1, y1, x2, y2]) => {
    if (Math.abs(y1 - y2) > EPSILON) {
      return false;
    }
    const overlap =
      Math.min(Math.max(x1, x2), bounds.maxX) - Math.max(Math.min(x1, x2), bounds.minX);
    return overlap > EPSILON && y1 >= bounds.minY - EPSILON && y1 <= bounds.maxY + EPSILON;
  });
  const [x1, y1, x2] = candidates.reduce((lowest, candidate) =>
    candidate[1] > lowest[1] ? candidate : lowest,
  );
  return { left: Math.min(x1, x2), right: Math.max(x1, x2), y: y1 };
}

function commandEndsAt(command: MotherPathCommand, x: number, y: number): boolean {
  return (
    command.mtd !== 'Z' && Math.abs(command.x - x) <= EPSILON && Math.abs(command.y - y) <= EPSILON
  );
}

export function replaceMotherBottomCutBoundary(
  mother: FoldingCartonMotherGeometry,
  replacement: readonly MotherPathCommand[],
): readonly MotherPathCommand[] {
  const backBottomY = dlistBounds(getMotherFace(mother, 'H').dlist).maxY;
  const leftHinge = getHorizontalBottomHinge(mother, 'FL');
  const startIndex = mother.cuts.findIndex((command) =>
    commandEndsAt(command, mother.targetXAnchors[5], leftHinge.y),
  );
  const endIndex = mother.cuts.findIndex(
    (command, index) =>
      index > startIndex && commandEndsAt(command, mother.targetXAnchors[1], backBottomY),
  );
  if (startIndex < 0 || endIndex < 0) {
    throw new Error('Could not isolate the original folding-carton bottom cut boundary');
  }

  const outerEnd = mother.cuts.findIndex((command) => command.mtd === 'Z');
  const originalBottomInternalStart = mother.cuts.findIndex(
    (command, index) =>
      index > outerEnd && command.mtd === 'M' && command.y >= backBottomY - EPSILON,
  );
  const suffixStart =
    originalBottomInternalStart >= 0 ? originalBottomInternalStart : mother.cuts.length;

  return [
    ...mother.cuts.slice(0, startIndex),
    ...replacement,
    ...mother.cuts.slice(endIndex + 1, suffixStart),
  ];
}

export function keepMotherSharedFolds(
  mother: FoldingCartonMotherGeometry,
): FoldingCartonMotherGeometry['folds'] {
  const bodyBottom = Math.min(
    dlistBounds(getMotherFace(mother, 'H').dlist).maxY,
    dlistBounds(getMotherFace(mother, 'FR').dlist).maxY,
    dlistBounds(getMotherFace(mother, 'F').dlist).maxY,
    dlistBounds(getMotherFace(mother, 'FL').dlist).maxY,
  );
  return mother.folds.filter(
    ([, y1, , y2]) => !(y1 > bodyBottom + EPSILON && y2 > bodyBottom + EPSILON),
  );
}

function reduceBounds(pieces: readonly FoldingCartonToolPiece[]): FoldingCartonFaceLocalBounds {
  return pieces.reduce<FoldingCartonFaceLocalBounds>(
    (bounds, piece) => ({
      minX: Math.min(bounds.minX, piece.bounds.minX),
      minY: Math.min(bounds.minY, piece.bounds.minY),
      maxX: Math.max(bounds.maxX, piece.bounds.maxX),
      maxY: Math.max(bounds.maxY, piece.bounds.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
}

export function composeFoldingCartonBottomVariant(
  mother: FoldingCartonMotherGeometry,
  variant: FoldingCartonBottomVariant,
): FoldingCartonToolGeometry {
  const faces = [
    ...mother.faces.filter((face) => !ORIGINAL_BOTTOM_FACE_IDS.has(face.id)),
    ...variant.faces,
  ];
  const pieces = faces.map(
    (face): FoldingCartonToolPiece => ({
      id: face.id,
      label: variant.labels[face.id] ?? getFoldingCartonFaceLabel(face.id),
      d: dlistToPath(face.dlist),
      outline: dlistToOutline(face.dlist),
      bounds: dlistBounds(face.dlist),
      fillable: isFoldingCartonFaceInteractive(face.id),
    }),
  );

  return {
    pieces,
    cutPaths: [dlistToPath(variant.cuts)],
    creaseLines: variant.folds,
    outerBleedPath: variant.outerBleedPath,
    bounds: reduceBounds(pieces),
  };
}
