/**
 * Auto Lock / 崩溃锁底刀模（历史文件名含 Glue，对应 style === 'auto_lock'）。
 *
 * 底部六块：
 *   HB / FB     主底（带咬合耳）
 *   HBR / FBR   胶片（预胶到 FRB / FLB）
 *   FRB / FLB   侧翼 mate
 *
 * 胶对约束与 3D 运动见 previewModel 中 AUTO_LOCK_GLUE_PAIRS 与 pair 角求解。
 */
import type { FoldingCartonFaceId } from '../types';
import {
  composeFoldingCartonBottomVariant,
  getHorizontalBottomHinge,
  getMotherFace,
  keepMotherSharedFolds,
  replaceMotherBottomCutBoundary,
} from './foldingCartonBottomVariantGeometry';
import {
  buildFoldingCartonOuterBleedPath,
  dlistBounds,
  getFoldingCartonMotherGeometry,
  transformDlist,
  transformPoint,
  type FoldingCartonMotherGeometry,
  type FoldingCartonToolGeometry,
  type MotherFace,
  type MotherPathCommand,
} from './foldingCartonDielineData';

const AUTO_LOCK_LABELS: Partial<Record<FoldingCartonFaceId, string>> = {
  HB: 'Glue Bottom Back',
  FB: 'Glue Bottom Front',
  FRB: 'Glue Bottom Right',
  FLB: 'Glue Bottom Left',
  HBR: 'Back Glue Tab',
  FBR: 'Front Glue Tab',
};

// HBR and FBR are crease-delimited subfaces inside the four bottom attachment groups.
const AUTO_LOCK_BOTTOM_TEMPLATE_FACES: readonly MotherFace[] = [
  {
    id: 'HB',
    dlist: [
      { mtd: 'M', x: 11.4, y: 186.2 },
      { mtd: 'L', x: 45.2, y: 186.2 },
      { mtd: 'L', x: 42.571572875253814, y: 188.82842712474618 },
      { mtd: 'L', x: 42.74834957055045, y: 189.00520382004282 },
      { mtd: 'L', x: 32.25355339059328, y: 199.5 },
      { mtd: 'L', x: 28.3, y: 199.5 },
      { mtd: 'L', x: 28.3, y: 202.0857864376269 },
      {
        mtd: 'A',
        x: 28.007106781186547,
        y: 202.79289321881345,
        rx: 1,
        ry: 1,
        ang: 0,
        arc: 0,
        dir: 1,
      },
      { mtd: 'L', x: 23.3, y: 207.5 },
      { mtd: 'L', x: 13.337261934044404, y: 207.5 },
      { mtd: 'L', x: 11.5, y: 186.5 },
      { mtd: 'A', x: 11.4, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
      { mtd: 'Z' },
    ],
  },
  {
    id: 'HBR',
    dlist: [
      { mtd: 'M', x: 42.74834957055045, y: 189.00520382004282 },
      { mtd: 'L', x: 45.1, y: 191.3568542494924 },
      { mtd: 'L', x: 45.1, y: 206.5 },
      { mtd: 'A', x: 44.1, y: 207.5, rx: 1, ry: 1, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 40.253553390593275, y: 207.5 },
      { mtd: 'L', x: 32.253553390593275, y: 199.5 },
      { mtd: 'Z' },
    ],
  },
  {
    id: 'FRB',
    dlist: [
      { mtd: 'M', x: 46, y: 186.2 },
      { mtd: 'L', x: 71.8, y: 186.2 },
      { mtd: 'L', x: 58.900000000000006, y: 199.5 },
      { mtd: 'L', x: 50.84080411574049, y: 199.5 },
      { mtd: 'L', x: 46, y: 186.2 },
      { mtd: 'Z' },
    ],
  },
  {
    id: 'FB',
    dlist: [
      { mtd: 'M', x: 72.60000000000001, y: 186.2 },
      { mtd: 'L', x: 106.4, y: 186.2 },
      { mtd: 'L', x: 103.77157287525381, y: 188.82842712474618 },
      { mtd: 'L', x: 103.94834957055045, y: 189.00520382004282 },
      { mtd: 'L', x: 93.45355339059327, y: 199.5 },
      { mtd: 'L', x: 89.5, y: 199.5 },
      { mtd: 'L', x: 89.5, y: 202.0857864376269 },
      {
        mtd: 'A',
        x: 89.20710678118655,
        y: 202.79289321881345,
        rx: 1,
        ry: 1,
        ang: 0,
        arc: 0,
        dir: 1,
      },
      { mtd: 'L', x: 84.5, y: 207.5 },
      { mtd: 'L', x: 74.53726193404441, y: 207.5 },
      { mtd: 'L', x: 72.7, y: 186.5 },
      { mtd: 'A', x: 72.60000000000001, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
      { mtd: 'Z' },
    ],
  },
  {
    id: 'FBR',
    dlist: [
      { mtd: 'M', x: 103.94834957055045, y: 189.00520382004282 },
      { mtd: 'L', x: 106.30000000000001, y: 191.3568542494924 },
      { mtd: 'L', x: 106.30000000000001, y: 206.5 },
      { mtd: 'A', x: 105.30000000000001, y: 207.5, rx: 1, ry: 1, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 101.45355339059329, y: 207.5 },
      { mtd: 'L', x: 93.45355339059329, y: 199.5 },
      { mtd: 'Z' },
    ],
  },
  {
    id: 'FLB',
    dlist: [
      { mtd: 'M', x: 107.20000000000002, y: 186.2 },
      { mtd: 'L', x: 132.9, y: 186.2 },
      { mtd: 'L', x: 120.10000000000001, y: 199.5 },
      { mtd: 'L', x: 112.04080411574051, y: 199.5 },
      { mtd: 'L', x: 107.20000000000002, y: 186.2 },
      { mtd: 'Z' },
    ],
  },
];

const AUTO_LOCK_BOTTOM_CUT_TEMPLATE: readonly MotherPathCommand[] = [
  { mtd: 'M', x: 132.9, y: 186.2 },
  { mtd: 'L', x: 120.10000000000001, y: 199.5 },
  { mtd: 'L', x: 112.04080411574051, y: 199.5 },
  { mtd: 'L', x: 107.20000000000002, y: 186.2 },
  { mtd: 'A', x: 106.8, y: 186, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'A', x: 106.4, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 103.77157287525381, y: 188.82842712474618 },
  { mtd: 'L', x: 106.30000000000001, y: 191.3568542494924 },
  { mtd: 'L', x: 106.30000000000001, y: 206.5 },
  { mtd: 'A', x: 105.30000000000001, y: 207.5, rx: 1, ry: 1, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 101.45355339059329, y: 207.5 },
  { mtd: 'L', x: 93.45355339059329, y: 199.5 },
  { mtd: 'L', x: 89.5, y: 199.5 },
  { mtd: 'L', x: 89.5, y: 202.0857864376269 },
  { mtd: 'A', x: 89.20710678118655, y: 202.79289321881345, rx: 1, ry: 1, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 84.5, y: 207.5 },
  { mtd: 'L', x: 74.53726193404441, y: 207.5 },
  { mtd: 'L', x: 72.7, y: 186.5 },
  { mtd: 'A', x: 72.60000000000001, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'A', x: 72.19999999999999, y: 186, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'A', x: 71.8, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 58.900000000000006, y: 199.5 },
  { mtd: 'L', x: 50.84080411574049, y: 199.5 },
  { mtd: 'L', x: 46, y: 186.2 },
  { mtd: 'A', x: 45.6, y: 186, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'A', x: 45.2, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 42.571572875253814, y: 188.82842712474618 },
  { mtd: 'L', x: 45.1, y: 191.3568542494924 },
  { mtd: 'L', x: 45.1, y: 206.5 },
  { mtd: 'A', x: 44.1, y: 207.5, rx: 1, ry: 1, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 40.253553390593275, y: 207.5 },
  { mtd: 'L', x: 32.253553390593275, y: 199.5 },
  { mtd: 'L', x: 28.3, y: 199.5 },
  { mtd: 'L', x: 28.3, y: 202.0857864376269 },
  { mtd: 'A', x: 28.007106781186547, y: 202.79289321881345, rx: 1, ry: 1, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 23.3, y: 207.5 },
  { mtd: 'L', x: 13.337261934044404, y: 207.5 },
  { mtd: 'L', x: 11.5, y: 186.5 },
  { mtd: 'A', x: 11.4, y: 186.2, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'A', x: 11, y: 186, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 11, y: 186 },
];

const AUTO_LOCK_INTERNAL_FOLDS = [
  [42.74834957055045, 189.00520382004282, 32.25355339059328, 199.5],
  [103.94834957055045, 189.00520382004282, 93.45355339059327, 199.5],
] as const;

const SOURCE_X_ANCHORS = [0, 11, 45.6, 72.2, 106.8, 132.9] as const;
const SOURCE_Y_ANCHORS = [
  186, 186.2, 186.5, 188.82842712474618, 191.3568542494924, 199.5, 202.0857864376269, 206.5, 207.5,
] as const;

function buildTargetYAnchors(bodyBottom: number, width: number): number[] {
  const depth = Math.max(1, width * 0.8);
  return [
    bodyBottom,
    bodyBottom + depth * 0.009,
    bodyBottom + depth * 0.023,
    bodyBottom + depth * 0.132,
    bodyBottom + depth * 0.249,
    bodyBottom + depth * 0.628,
    bodyBottom + depth * 0.748,
    bodyBottom + depth * 0.953,
    bodyBottom + depth,
  ];
}

function buildAutoLockBottom(
  mother: FoldingCartonMotherGeometry,
  width: number,
): Pick<FoldingCartonToolGeometry, 'creaseLines'> & {
  faces: readonly MotherFace[];
  cuts: readonly MotherPathCommand[];
} {
  const backBottomY = dlistBounds(getMotherFace(mother, 'H').dlist).maxY;
  const leftHinge = getHorizontalBottomHinge(mother, 'FL');
  const targetYAnchors = buildTargetYAnchors(backBottomY, width);
  const transform = (dlist: readonly MotherPathCommand[]) =>
    transformDlist(
      dlist,
      mother.targetXAnchors,
      targetYAnchors,
      SOURCE_X_ANCHORS,
      SOURCE_Y_ANCHORS,
    );
  const transformedCutTemplate = transform(AUTO_LOCK_BOTTOM_CUT_TEMPLATE);
  const bottomCutReplacement: readonly MotherPathCommand[] = [
    { mtd: 'L', x: mother.targetXAnchors[5], y: leftHinge.y },
    ...transformedCutTemplate.slice(1, -1),
    { mtd: 'L', x: mother.targetXAnchors[1], y: backBottomY },
  ];
  const internalFolds = AUTO_LOCK_INTERNAL_FOLDS.map(([x1, y1, x2, y2]) => {
    const start = transformPoint(
      x1,
      y1,
      mother.targetXAnchors,
      targetYAnchors,
      SOURCE_X_ANCHORS,
      SOURCE_Y_ANCHORS,
    );
    const end = transformPoint(
      x2,
      y2,
      mother.targetXAnchors,
      targetYAnchors,
      SOURCE_X_ANCHORS,
      SOURCE_Y_ANCHORS,
    );
    return [start.x, start.y, end.x, end.y] as const;
  });

  return {
    faces: AUTO_LOCK_BOTTOM_TEMPLATE_FACES.map((face) => ({
      id: face.id,
      dlist: transform(face.dlist),
    })),
    cuts: replaceMotherBottomCutBoundary(mother, bottomCutReplacement),
    creaseLines: [...keepMotherSharedFolds(mother), ...internalFolds],
  };
}

export function getFoldingCartonGlueGeometry(
  length: number,
  width: number,
  height: number,
): FoldingCartonToolGeometry {
  const safeLength = Math.max(1, length);
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const mother = getFoldingCartonMotherGeometry(safeLength, safeWidth, safeHeight);
  const bottom = buildAutoLockBottom(mother, safeWidth);

  return composeFoldingCartonBottomVariant(mother, {
    faces: bottom.faces,
    cuts: bottom.cuts,
    folds: bottom.creaseLines,
    labels: AUTO_LOCK_LABELS,
    outerBleedPath: buildFoldingCartonOuterBleedPath(bottom.cuts),
  });
}
