/**
 * Folding Carton 双插舌（double_tuck）刀模母版与通用几何类型。
 *
 * 产出：各 face 的 path / outline / bounds、裁切线、压痕、外 bleed。
 * Snap / Auto Lock 在母版 body+顶盖上替换底部（见 *DielineData / bottomVariant）。
 *
 * 面 ID 约定（盒身从背板展开）：
 *   H 背 | FR 右襟侧（视觉常为左墙）| F 前 | FL 左襟侧（视觉常为右墙）| HL 粘合襟
 *   HT2/HT1 顶盖 | FRT/FLT 顶防尘 | FB2/FB1 底插舌 | FRB/FLB 底防尘
 */
import type { FoldingCartonFaceId } from '../types';
import { buildBleedPathFromCutPath } from './dielineBleedPath';
import { dropGeneralSelfIntersectionLoops } from './foldingCartonBleed';

export interface FoldingCartonFaceEntry {
  id: FoldingCartonFaceId;
  label: string;
}

export interface FoldingCartonFaceLocalBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface FoldingCartonOutlinePoint {
  x: number;
  y: number;
}

export interface FoldingCartonToolPiece extends FoldingCartonFaceEntry {
  d: string;
  outline: readonly FoldingCartonOutlinePoint[];
  bounds: FoldingCartonFaceLocalBounds;
  fillable: boolean;
}

export interface FoldingCartonToolGeometry {
  pieces: readonly FoldingCartonToolPiece[];
  cutPaths: readonly string[];
  creaseLines: ReadonlyArray<readonly [number, number, number, number]>;
  outerBleedPath: string;
  bounds: FoldingCartonFaceLocalBounds;
}

const NON_INTERACTIVE_FOLDING_CARTON_FACES = new Set<FoldingCartonFaceId>(['HL']);
const FOLDING_CARTON_LINKED_SELECTION_GROUPS: ReadonlyArray<readonly FoldingCartonFaceId[]> = [
  ['HT1', 'HT2'],
];

export const FOLDING_CARTON_REF_L_MM = 34;
export const FOLDING_CARTON_REF_W_MM = 26;
export const FOLDING_CARTON_REF_H_MM = 148;
export const FOLDING_CARTON_GLUE_FLAP_MM = 11;
const FOLDING_CARTON_SIDE_WING_WIDTH_RATIO = FOLDING_CARTON_REF_L_MM / 2 / FOLDING_CARTON_REF_W_MM;

type MoveLineCommand = {
  mtd: 'M' | 'L';
  x: number;
  y: number;
};

type ArcCommand = {
  mtd: 'A';
  x: number;
  y: number;
  rx: number;
  ry: number;
  ang: number;
  arc: number;
  dir: number;
};

type QuadCommand = {
  mtd: 'Q';
  cx: number;
  cy: number;
  x: number;
  y: number;
};

type CloseCommand = {
  mtd: 'Z';
  x?: number | undefined;
  y?: number;
};

export type MotherPathCommand = MoveLineCommand | ArcCommand | QuadCommand | CloseCommand;

export type MotherFace = {
  id: FoldingCartonFaceId;
  dlist: readonly MotherPathCommand[];
};

export type FoldingCartonXAnchors = readonly [number, number, number, number, number, number];

export interface FoldingCartonMotherGeometry {
  faces: readonly MotherFace[];
  cuts: readonly MotherPathCommand[];
  folds: ReadonlyArray<readonly [number, number, number, number]>;
  targetXAnchors: FoldingCartonXAnchors;
  targetYAnchors: readonly number[];
}

const FACE_LABELS: Partial<Record<FoldingCartonFaceId, string>> = {
  HL: 'Glue Flap',
  H: 'Back Panel',
  FR: 'Right Panel',
  F: 'Front Panel',
  FL: 'Left Panel',
  HT2: 'Top Inner Flap',
  HT1: 'Top Main Tuck',
  FRT: 'Top Dust Flap Right',
  FLT: 'Top Dust Flap Left',
  FB2: 'Bottom Inner Flap',
  FB1: 'Bottom Main Tuck',
  FRB: 'Bottom Dust Flap Right',
  FLB: 'Bottom Dust Flap Left',
  HB: 'Bottom Lock Back',
  FB: 'Bottom Lock Front',
  HBR: 'Auto Lock Back Glue Tab',
  FBR: 'Auto Lock Front Glue Tab',
};

export function getFoldingCartonFaceLabel(faceId: FoldingCartonFaceId): string {
  return FACE_LABELS[faceId] ?? faceId;
}

export const FOLDING_CARTON_FACE_ENTRIES: readonly FoldingCartonFaceEntry[] = (
  Object.entries(FACE_LABELS) as Array<[FoldingCartonFaceId, string]>
).map(([id, label]) => ({ id, label }));

const TEMPLATE_FACES: readonly MotherFace[] = [
  {
    id: 'H',
    dlist: [
      { mtd: 'M', x: 11, y: 36.75 },
      { mtd: 'L', x: 45, y: 36.75 },
      { mtd: 'L', x: 45, y: 184.75 },
      { mtd: 'L', x: 11, y: 184.75 },
      { mtd: 'L', x: 11, y: 37.25 },
      { mtd: 'L', x: 11, y: 36.75 },
      { mtd: 'Z', x: 11, y: 36.75 },
    ],
  },
  {
    id: 'FR',
    dlist: [
      { mtd: 'M', x: 45, y: 36.75 },
      { mtd: 'A', x: 46.0653311931459, y: 37.25, rx: 0.65, ry: 0.65, ang: 0, arc: 0, dir: 0 },
      { mtd: 'L', x: 70.5, y: 37.25 },
      { mtd: 'L', x: 71, y: 37.25 },
      { mtd: 'L', x: 71, y: 185.25 },
      {
        mtd: 'A',
        x: 69.93466880685409,
        y: 184.75,
        rx: 0.65,
        ry: 0.65,
        ang: 0,
        arc: 0,
        dir: 0,
      },
      { mtd: 'L', x: 45.5, y: 184.75 },
      { mtd: 'L', x: 45, y: 184.75 },
      { mtd: 'L', x: 45, y: 36.75 },
      { mtd: 'Z', x: 45, y: 36.75 },
    ],
  },
  {
    id: 'F',
    dlist: [
      { mtd: 'M', x: 71, y: 37.25 },
      { mtd: 'L', x: 105, y: 37.25 },
      { mtd: 'L', x: 105, y: 185.25 },
      { mtd: 'L', x: 71, y: 185.25 },
      { mtd: 'L', x: 71, y: 37.25 },
      { mtd: 'Z', x: 71, y: 37.25 },
    ],
  },
  {
    id: 'FL',
    dlist: [
      { mtd: 'M', x: 105, y: 37.25 },
      { mtd: 'L', x: 105.5, y: 37.25 },
      { mtd: 'L', x: 130.5, y: 37.25 },
      { mtd: 'L', x: 130.5, y: 184.75 },
      { mtd: 'L', x: 106.06533119314591, y: 184.75 },
      { mtd: 'A', x: 105, y: 185.25, rx: 0.65, ry: 0.65, ang: 0, arc: 0, dir: 0 },
      { mtd: 'L', x: 105, y: 37.25 },
      { mtd: 'Z', x: 105, y: 37.25 },
    ],
  },
  {
    id: 'HT2',
    dlist: [
      { mtd: 'M', x: 11, y: 36.75 },
      { mtd: 'L', x: 11, y: 10.75 },
      { mtd: 'L', x: 11.5, y: 10.75 },
      { mtd: 'L', x: 14.5, y: 10.75 },
      { mtd: 'A', x: 15, y: 11.25, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 15, y: 11.5 },
      { mtd: 'L', x: 41, y: 11.5 },
      { mtd: 'L', x: 41, y: 11.25 },
      { mtd: 'A', x: 41.5, y: 10.75, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 44.5, y: 10.75 },
      { mtd: 'L', x: 45, y: 10.75 },
      { mtd: 'L', x: 45, y: 36.75 },
      { mtd: 'L', x: 11, y: 36.75 },
      { mtd: 'Z', x: 11, y: 36.75 },
    ],
  },
  {
    id: 'HT1',
    dlist: [
      { mtd: 'M', x: 11.5, y: 10.75 },
      { mtd: 'L', x: 11.5, y: 4 },
      { mtd: 'A', x: 15.5, y: 0, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 40.5, y: 0 },
      { mtd: 'A', x: 44.5, y: 4, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 44.5, y: 10.75 },
      { mtd: 'L', x: 41.5, y: 10.75 },
      { mtd: 'A', x: 41, y: 11.25, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
      { mtd: 'L', x: 41, y: 11.5 },
      { mtd: 'L', x: 15, y: 11.5 },
      { mtd: 'L', x: 15, y: 11.25 },
      { mtd: 'A', x: 14.5, y: 10.75, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
      { mtd: 'L', x: 11.5, y: 10.75 },
      { mtd: 'Z', x: 11.5, y: 10.75 },
    ],
  },
  {
    id: 'FB2',
    dlist: [
      { mtd: 'M', x: 105, y: 185.25 },
      { mtd: 'L', x: 105, y: 211.25 },
      { mtd: 'L', x: 104.5, y: 211.25 },
      { mtd: 'L', x: 101.5, y: 211.25 },
      { mtd: 'A', x: 101, y: 210.75, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 101, y: 210.5 },
      { mtd: 'L', x: 75, y: 210.5 },
      { mtd: 'L', x: 75, y: 210.75 },
      { mtd: 'A', x: 74.5, y: 211.25, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 71.5, y: 211.25 },
      { mtd: 'L', x: 71, y: 211.25 },
      { mtd: 'L', x: 71, y: 185.25 },
      { mtd: 'L', x: 105, y: 185.25 },
      { mtd: 'Z', x: 105, y: 185.25 },
    ],
  },
  {
    id: 'FB1',
    dlist: [
      { mtd: 'M', x: 104.5, y: 211.25 },
      { mtd: 'L', x: 104.5, y: 218 },
      { mtd: 'A', x: 100.5, y: 222, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 75.5, y: 222 },
      { mtd: 'A', x: 71.5, y: 218, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
      { mtd: 'L', x: 71.5, y: 211.25 },
      { mtd: 'L', x: 74.5, y: 211.25 },
      { mtd: 'A', x: 75, y: 210.75, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
      { mtd: 'L', x: 75, y: 210.5 },
      { mtd: 'L', x: 101, y: 210.5 },
      { mtd: 'L', x: 101, y: 210.75 },
      { mtd: 'A', x: 101.5, y: 211.25, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
      { mtd: 'L', x: 104.5, y: 211.25 },
      { mtd: 'Z', x: 104.5, y: 211.25 },
    ],
  },
  {
    id: 'FRT',
    dlist: [
      { mtd: 'M', x: 46.0653311931459, y: 37.25 },
      {
        mtd: 'A',
        x: 46.16609155301019,
        y: 37.14515757478698,
        rx: 0.65,
        ry: 0.65,
        ang: 0,
        arc: 0,
        dir: 0,
      },
      { mtd: 'L', x: 48, y: 34.75 },
      { mtd: 'L', x: 48, y: 17.25 },
      { mtd: 'L', x: 66.20774925078996, y: 17.25 },
      { mtd: 'L', x: 66.20774925078996, y: 17.25 },
      { mtd: 'L', x: 68.5, y: 30.25 },
      { mtd: 'L', x: 70.5, y: 32.25 },
      { mtd: 'L', x: 70.5, y: 37.25 },
      { mtd: 'L', x: 48.56533119314591, y: 37.25 },
      { mtd: 'Z', x: 48.56533119314591, y: 37.25 },
    ],
  },
  {
    id: 'FLT',
    dlist: [
      { mtd: 'M', x: 105.5, y: 37.25 },
      { mtd: 'L', x: 105.5, y: 32.25 },
      { mtd: 'L', x: 107.5, y: 30.25 },
      { mtd: 'L', x: 109.79225074921004, y: 17.25 },
      { mtd: 'L', x: 109.79225074921004, y: 17.25 },
      { mtd: 'L', x: 127.5, y: 17.25 },
      { mtd: 'L', x: 127.5, y: 34.75 },
      { mtd: 'L', x: 130.5, y: 37.25 },
      { mtd: 'L', x: 105.5, y: 37.25 },
      { mtd: 'Z', x: 105.5, y: 37.25 },
    ],
  },
  {
    id: 'FRB',
    dlist: [
      { mtd: 'M', x: 69.93466880685409, y: 184.75 },
      {
        mtd: 'A',
        x: 69.83390844698981,
        y: 184.854842425213,
        rx: 0.65,
        ry: 0.65,
        ang: 0,
        arc: 0,
        dir: 0,
      },
      { mtd: 'L', x: 68, y: 187.25 },
      { mtd: 'L', x: 68, y: 204.75 },
      { mtd: 'L', x: 49.79225074921004, y: 204.75 },
      { mtd: 'L', x: 49.79225074921004, y: 204.75 },
      { mtd: 'L', x: 47.5, y: 191.75 },
      { mtd: 'L', x: 45.5, y: 189.75 },
      { mtd: 'L', x: 45.5, y: 184.75 },
      { mtd: 'L', x: 67.43466880685409, y: 184.75 },
      { mtd: 'Z', x: 67.43466880685409, y: 184.75 },
    ],
  },
  {
    id: 'FLB',
    dlist: [
      { mtd: 'M', x: 106.06533119314591, y: 184.75 },
      { mtd: 'L', x: 109.06533119314594, y: 184.75 },
      { mtd: 'L', x: 130.50000000000003, y: 184.75 },
      { mtd: 'L', x: 130.50000000000003, y: 189.75 },
      { mtd: 'L', x: 128.50000000000003, y: 191.75 },
      { mtd: 'L', x: 126.20774925078997, y: 204.75 },
      { mtd: 'L', x: 126.20774925078997, y: 204.75 },
      { mtd: 'L', x: 108.00000000000001, y: 204.75 },
      { mtd: 'L', x: 108.00000000000001, y: 187.25 },
      { mtd: 'L', x: 106.1660915530102, y: 184.854842425213 },
      {
        mtd: 'A',
        x: 106.06533119314591,
        y: 184.75,
        rx: 0.65,
        ry: 0.65,
        ang: 0,
        arc: 0,
        dir: 0,
      },
      { mtd: 'Z', x: 109.06533119314594, y: 184.75 },
    ],
  },
  {
    id: 'HL',
    dlist: [
      { mtd: 'M', x: 11, y: 184.75 },
      { mtd: 'L', x: 0, y: 181.80255888325766 },
      { mtd: 'L', x: 0, y: 40.19744111674237 },
      { mtd: 'L', x: 11, y: 37.25000000000002 },
      { mtd: 'L', x: 11, y: 184.75000000000003 },
      { mtd: 'Z', x: 11, y: 184.75000000000003 },
    ],
  },
] as const;

const TEMPLATE_CUTS: readonly MotherPathCommand[] = [
  { mtd: 'M', x: 11, y: 37.25 },
  { mtd: 'L', x: 11, y: 10.75 },
  { mtd: 'L', x: 11.5, y: 10.75 },
  { mtd: 'L', x: 11.5, y: 4 },
  { mtd: 'A', x: 15.5, y: 0, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 40.5, y: 0 },
  { mtd: 'A', x: 44.5, y: 4, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 44.5, y: 10.75 },
  { mtd: 'L', x: 45, y: 10.75 },
  { mtd: 'L', x: 45, y: 36.75 },
  { mtd: 'A', x: 46.0653311931459, y: 37.25, rx: 0.65, ry: 0.65, ang: 0, arc: 0, dir: 0 },
  {
    mtd: 'A',
    x: 46.16609155301019,
    y: 37.14515757478698,
    rx: 0.65,
    ry: 0.65,
    ang: 0,
    arc: 0,
    dir: 0,
  },
  { mtd: 'L', x: 48, y: 34.75 },
  { mtd: 'L', x: 48, y: 17.25 },
  { mtd: 'L', x: 66.20774925078996, y: 17.25 },
  { mtd: 'L', x: 66.20774925078996, y: 17.25 },
  { mtd: 'L', x: 68.5, y: 30.25 },
  { mtd: 'L', x: 70.5, y: 32.25 },
  { mtd: 'L', x: 70.5, y: 37.25 },
  { mtd: 'L', x: 105.5, y: 37.25 },
  { mtd: 'L', x: 105.5, y: 32.25 },
  { mtd: 'L', x: 107.5, y: 30.25 },
  { mtd: 'L', x: 109.79225074921004, y: 17.25 },
  { mtd: 'L', x: 109.79225074921004, y: 17.25 },
  { mtd: 'L', x: 127.5, y: 17.25 },
  { mtd: 'L', x: 127.5, y: 34.75 },
  { mtd: 'L', x: 130.5, y: 37.25 },
  { mtd: 'L', x: 130.5, y: 184.75 },
  { mtd: 'L', x: 130.50000000000003, y: 184.75 },
  { mtd: 'L', x: 130.50000000000003, y: 189.75 },
  { mtd: 'L', x: 128.50000000000003, y: 191.75 },
  { mtd: 'L', x: 126.20774925078997, y: 204.75 },
  { mtd: 'L', x: 126.20774925078997, y: 204.75 },
  { mtd: 'L', x: 108.00000000000001, y: 204.75 },
  { mtd: 'L', x: 108.00000000000001, y: 187.25 },
  { mtd: 'L', x: 106.1660915530102, y: 184.854842425213 },
  { mtd: 'A', x: 105, y: 185.25, rx: 0.65, ry: 0.65, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 105, y: 211.25 },
  { mtd: 'L', x: 104.5, y: 211.25 },
  { mtd: 'L', x: 104.5, y: 218 },
  { mtd: 'A', x: 100.5, y: 222, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 75.5, y: 222 },
  { mtd: 'A', x: 71.5, y: 218, rx: 4, ry: 4, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 71.5, y: 211.25 },
  { mtd: 'L', x: 71, y: 211.25 },
  { mtd: 'L', x: 71, y: 185.25 },
  {
    mtd: 'A',
    x: 69.93466880685409,
    y: 184.75,
    rx: 0.65,
    ry: 0.65,
    ang: 0,
    arc: 0,
    dir: 0,
  },
  {
    mtd: 'A',
    x: 69.83390844698981,
    y: 184.854842425213,
    rx: 0.65,
    ry: 0.65,
    ang: 0,
    arc: 0,
    dir: 0,
  },
  { mtd: 'L', x: 68, y: 187.25 },
  { mtd: 'L', x: 68, y: 204.75 },
  { mtd: 'L', x: 49.79225074921004, y: 204.75 },
  { mtd: 'L', x: 49.79225074921004, y: 204.75 },
  { mtd: 'L', x: 47.5, y: 191.75 },
  { mtd: 'L', x: 45.5, y: 189.75 },
  { mtd: 'L', x: 45.5, y: 184.75 },
  { mtd: 'L', x: 11, y: 184.75 },
  { mtd: 'L', x: 0, y: 181.80255888325766 },
  { mtd: 'L', x: 0, y: 40.19744111674237 },
  { mtd: 'L', x: 11, y: 37.25000000000002 },
  { mtd: 'Z', x: 11, y: 37.25000000000002 },
  { mtd: 'M', x: 11.5, y: 10.75 },
  { mtd: 'L', x: 14.5, y: 10.75 },
  { mtd: 'A', x: 15, y: 11.25, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 15, y: 12 },
  { mtd: 'M', x: 44.5, y: 10.75 },
  { mtd: 'L', x: 41.5, y: 10.75 },
  { mtd: 'A', x: 41, y: 11.25, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 41, y: 12 },
  { mtd: 'M', x: 71.5, y: 211.25 },
  { mtd: 'L', x: 74.5, y: 211.25 },
  { mtd: 'A', x: 75, y: 210.75, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 0 },
  { mtd: 'L', x: 75, y: 210 },
  { mtd: 'M', x: 104.5, y: 211.25 },
  { mtd: 'L', x: 101.5, y: 211.25 },
  { mtd: 'A', x: 101, y: 210.75, rx: 0.5, ry: 0.5, ang: 0, arc: 0, dir: 1 },
  { mtd: 'L', x: 101, y: 210 },
];

const TEMPLATE_FOLDS: ReadonlyArray<readonly [number, number, number, number]> = [
  [11, 36.75, 45, 36.75],
  [45, 36.75, 45, 184.75],
  [11, 184.75, 11, 37.25],
  [46.0653311931459, 37.25, 70.5, 37.25],
  [71, 37.25, 71, 185.25],
  [69.93466880685409, 184.75, 45.5, 184.75],
  [105, 37.25, 105, 185.25],
  [105, 185.25, 71, 185.25],
  [105.5, 37.25, 130.5, 37.25],
  [130.5, 184.75, 106.06533119314591, 184.75],
  [15, 11.5, 41, 11.5],
  [101, 210.5, 75, 210.5],
] as const;

const X_SOURCE_ANCHORS = [0, 11, 45, 71, 105, 130.5] as const;
const Y_SOURCE_ANCHORS = [
  0, 4, 10.75, 11.25, 11.5, 17.25, 30.25, 32.25, 34.75, 36.75, 37.25, 184.75, 185.25, 187.25,
  189.75, 191.75, 204.75, 210.5, 210.75, 211.25, 218, 222,
] as const;

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value);
}

function commandToPath(command: MotherPathCommand): string {
  switch (command.mtd) {
    case 'M':
    case 'L':
      return `${command.mtd} ${formatNumber(command.x)} ${formatNumber(command.y)}`;
    case 'Q':
      return `Q ${formatNumber(command.cx)} ${formatNumber(command.cy)} ${formatNumber(command.x)} ${formatNumber(command.y)}`;
    case 'A':
      return `A ${formatNumber(command.rx)} ${formatNumber(command.ry)} ${formatNumber(command.ang)} ${formatNumber(command.arc)} ${formatNumber(command.dir)} ${formatNumber(command.x)} ${formatNumber(command.y)}`;
    case 'Z':
      return 'Z';
  }
}

export function dlistToPath(dlist: readonly MotherPathCommand[]): string {
  return dlist.map(commandToPath).join(' ');
}

const OUTLINE_EPSILON = 1e-6;

function pointsAlmostEqual(a: FoldingCartonOutlinePoint, b: FoldingCartonOutlinePoint): boolean {
  return Math.abs(a.x - b.x) <= OUTLINE_EPSILON && Math.abs(a.y - b.y) <= OUTLINE_EPSILON;
}

function pushOutlinePoint(points: FoldingCartonOutlinePoint[], point: FoldingCartonOutlinePoint) {
  const previous = points[points.length - 1];
  if (previous && pointsAlmostEqual(previous, point)) {
    return;
  }
  points.push(point);
}

function vectorAngle(ux: number, uy: number, vx: number, vy: number): number {
  const dot = ux * vx + uy * vy;
  const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (len <= OUTLINE_EPSILON) {
    return 0;
  }
  const clamped = Math.max(-1, Math.min(1, dot / len));
  const sign = ux * vy - uy * vx < 0 ? -1 : 1;
  return sign * Math.acos(clamped);
}

function sampleQuadraticOutline(
  start: FoldingCartonOutlinePoint,
  command: QuadCommand,
): FoldingCartonOutlinePoint[] {
  const points: FoldingCartonOutlinePoint[] = [];
  const segmentCount = 8;
  for (let step = 1; step <= segmentCount; step += 1) {
    const t = step / segmentCount;
    const inv = 1 - t;
    points.push({
      x: inv * inv * start.x + 2 * inv * t * command.cx + t * t * command.x,
      y: inv * inv * start.y + 2 * inv * t * command.cy + t * t * command.y,
    });
  }
  return points;
}

function sampleArcOutline(
  start: FoldingCartonOutlinePoint,
  command: ArcCommand,
): FoldingCartonOutlinePoint[] {
  const end = { x: command.x, y: command.y };
  let rx = Math.abs(command.rx);
  let ry = Math.abs(command.ry);
  if (rx <= OUTLINE_EPSILON || ry <= OUTLINE_EPSILON || pointsAlmostEqual(start, end)) {
    return [end];
  }

  const phi = (command.ang * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (start.x - end.x) / 2;
  const dy = (start.y - end.y) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const scale = Math.sqrt(lambda);
    rx *= scale;
    ry *= scale;
  }

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;
  const denominator = rxSq * y1pSq + rySq * x1pSq;
  const numerator = rxSq * rySq - rxSq * y1pSq - rySq * x1pSq;
  const centerFactor =
    denominator <= OUTLINE_EPSILON
      ? 0
      : (command.arc === command.dir ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator));

  const cxp = centerFactor * ((rx * y1p) / ry);
  const cyp = centerFactor * (-(ry * x1p) / rx);
  const cx = cosPhi * cxp - sinPhi * cyp + (start.x + end.x) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (start.y + end.y) / 2;
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const startAngle = vectorAngle(1, 0, ux, uy);
  let deltaAngle = vectorAngle(ux, uy, vx, vy);
  if (!command.dir && deltaAngle > 0) {
    deltaAngle -= Math.PI * 2;
  }
  if (command.dir && deltaAngle < 0) {
    deltaAngle += Math.PI * 2;
  }

  const segmentCount = Math.max(2, Math.ceil(Math.abs(deltaAngle) / (Math.PI / 12)));
  const points: FoldingCartonOutlinePoint[] = [];
  for (let step = 1; step <= segmentCount; step += 1) {
    const angle = startAngle + (deltaAngle * step) / segmentCount;
    points.push({
      x: cosPhi * rx * Math.cos(angle) - sinPhi * ry * Math.sin(angle) + cx,
      y: sinPhi * rx * Math.cos(angle) + cosPhi * ry * Math.sin(angle) + cy,
    });
  }
  return points;
}

export function dlistToOutline(
  dlist: readonly MotherPathCommand[],
): readonly FoldingCartonOutlinePoint[] {
  const points: FoldingCartonOutlinePoint[] = [];
  let currentPoint: FoldingCartonOutlinePoint | null = null;
  let subpathStart: FoldingCartonOutlinePoint | null = null;

  for (const command of dlist) {
    switch (command.mtd) {
      case 'M':
        currentPoint = { x: command.x, y: command.y };
        subpathStart = currentPoint;
        pushOutlinePoint(points, currentPoint);
        break;
      case 'L':
        currentPoint = { x: command.x, y: command.y };
        pushOutlinePoint(points, currentPoint);
        break;
      case 'Q':
        if (!currentPoint) {
          currentPoint = { x: command.x, y: command.y };
          pushOutlinePoint(points, currentPoint);
          break;
        }
        for (const point of sampleQuadraticOutline(currentPoint, command)) {
          pushOutlinePoint(points, point);
        }
        currentPoint = { x: command.x, y: command.y };
        break;
      case 'A':
        if (!currentPoint) {
          currentPoint = { x: command.x, y: command.y };
          pushOutlinePoint(points, currentPoint);
          break;
        }
        for (const point of sampleArcOutline(currentPoint, command)) {
          pushOutlinePoint(points, point);
        }
        currentPoint = { x: command.x, y: command.y };
        break;
      case 'Z':
        currentPoint = subpathStart;
        break;
    }
  }

  if (points.length > 1 && pointsAlmostEqual(points[0]!, points[points.length - 1]!)) {
    points.pop();
  }

  return points;
}

function mapPiecewise(
  value: number,
  sourceAnchors: readonly number[],
  targetAnchors: readonly number[],
): number {
  if (sourceAnchors.length !== targetAnchors.length) {
    throw new Error('Anchor arrays must have the same length.');
  }

  const lastIndex = sourceAnchors.length - 1;
  const epsilon = 1e-9;
  if (value <= sourceAnchors[0]! + epsilon) {
    return targetAnchors[0]!;
  }
  if (value >= sourceAnchors[lastIndex]! - epsilon) {
    return targetAnchors[lastIndex]!;
  }

  for (let index = 0; index < lastIndex; index += 1) {
    const sourceStart = sourceAnchors[index]!;
    const sourceEnd = sourceAnchors[index + 1]!;
    if (value <= sourceEnd + epsilon) {
      const targetStart = targetAnchors[index]!;
      const targetEnd = targetAnchors[index + 1]!;
      const span = sourceEnd - sourceStart;
      if (Math.abs(span) <= epsilon) {
        return targetEnd;
      }
      const ratio = (value - sourceStart) / span;
      return targetStart + (targetEnd - targetStart) * ratio;
    }
  }

  return targetAnchors[lastIndex]!;
}

function axisScaleAt(
  value: number,
  sourceAnchors: readonly number[],
  targetAnchors: readonly number[],
): number {
  if (sourceAnchors.length !== targetAnchors.length || sourceAnchors.length < 2) {
    return 1;
  }

  const lastIndex = sourceAnchors.length - 1;
  const epsilon = 1e-9;

  if (value <= sourceAnchors[0]! + epsilon) {
    const span = sourceAnchors[1]! - sourceAnchors[0]!;
    if (Math.abs(span) <= epsilon) {
      return 1;
    }
    return (targetAnchors[1]! - targetAnchors[0]!) / span;
  }

  if (value >= sourceAnchors[lastIndex]! - epsilon) {
    const span = sourceAnchors[lastIndex]! - sourceAnchors[lastIndex - 1]!;
    if (Math.abs(span) <= epsilon) {
      return 1;
    }
    return (targetAnchors[lastIndex]! - targetAnchors[lastIndex - 1]!) / span;
  }

  for (let index = 0; index < lastIndex; index += 1) {
    const sourceStart = sourceAnchors[index]!;
    const sourceEnd = sourceAnchors[index + 1]!;
    if (value <= sourceEnd + epsilon) {
      const span = sourceEnd - sourceStart;
      if (Math.abs(span) <= epsilon) {
        return 1;
      }
      return (targetAnchors[index + 1]! - targetAnchors[index]!) / span;
    }
  }

  return 1;
}

function buildTargetXAnchors(length: number, width: number): FoldingCartonXAnchors {
  const glueFlap = FOLDING_CARTON_GLUE_FLAP_MM;
  return [
    0,
    glueFlap,
    glueFlap + length,
    glueFlap + length + width,
    glueFlap + length + width + length,
    glueFlap + length + width + length + Math.max(0, width - 0.5),
  ];
}

function resolveSideWingDepth(length: number, width: number): number {
  return Math.max(1, Math.min(width * FOLDING_CARTON_SIDE_WING_WIDTH_RATIO, length / 2));
}

function buildTargetYAnchors(length: number, width: number, height: number): number[] {
  const topInnerDepth = Math.max(1, width);
  const sideWingDepth = resolveSideWingDepth(length, width);
  const bodyTop = 11.25 + topInnerDepth;
  const bodyTopMinus = 10.75 + topInnerDepth;
  const bodyBottom = bodyTop + height;
  const bodyBottomMinus = bodyTopMinus + height;
  const topWingTop = bodyTop - sideWingDepth;
  const topWingShoulder1 = bodyTop - sideWingDepth * 0.35;
  const topWingShoulder2 = bodyTop - sideWingDepth * 0.25;
  const topWingShoulder3 = bodyTop - sideWingDepth * 0.125;
  const bottomWingShoulder1 = bodyBottom + sideWingDepth * 0.1;
  const bottomWingShoulder2 = bodyBottom + sideWingDepth * 0.225;
  const bottomWingShoulder3 = bodyBottom + sideWingDepth * 0.325;
  const bottomWingBottom = bodyBottom + sideWingDepth - 0.5;
  const bottomInnerFold0 = bodyBottom + topInnerDepth - 0.75;
  const bottomInnerFold1 = bodyBottom + topInnerDepth - 0.5;
  const bottomInnerFold2 = bodyBottom + topInnerDepth;

  return [
    0,
    4,
    10.75,
    11.25,
    11.5,
    topWingTop,
    topWingShoulder1,
    topWingShoulder2,
    topWingShoulder3,
    bodyTopMinus,
    bodyTop,
    bodyBottomMinus,
    bodyBottom,
    bottomWingShoulder1,
    bottomWingShoulder2,
    bottomWingShoulder3,
    bottomWingBottom,
    bottomInnerFold0,
    bottomInnerFold1,
    bottomInnerFold2,
    bottomInnerFold2 + 6.75,
    bottomInnerFold2 + 10.75,
  ];
}

export function transformPoint(
  x: number,
  y: number,
  targetXAnchors: FoldingCartonXAnchors,
  targetYAnchors: readonly number[],
  sourceXAnchors: readonly number[] = X_SOURCE_ANCHORS,
  sourceYAnchors: readonly number[] = Y_SOURCE_ANCHORS,
) {
  return {
    x: mapPiecewise(x, sourceXAnchors, targetXAnchors),
    y: mapPiecewise(y, sourceYAnchors, targetYAnchors),
  };
}

export function transformDlist(
  dlist: readonly MotherPathCommand[],
  targetXAnchors: FoldingCartonXAnchors,
  targetYAnchors: readonly number[],
  sourceXAnchors: readonly number[] = X_SOURCE_ANCHORS,
  sourceYAnchors: readonly number[] = Y_SOURCE_ANCHORS,
): MotherPathCommand[] {
  let currentPoint: { x: number; y: number } | null = null;

  return dlist.map((command) => {
    switch (command.mtd) {
      case 'M':
      case 'L': {
        const point = transformPoint(
          command.x,
          command.y,
          targetXAnchors,
          targetYAnchors,
          sourceXAnchors,
          sourceYAnchors,
        );
        currentPoint = { x: command.x, y: command.y };
        return { ...command, ...point };
      }
      case 'Q': {
        const control = transformPoint(
          command.cx,
          command.cy,
          targetXAnchors,
          targetYAnchors,
          sourceXAnchors,
          sourceYAnchors,
        );
        const point = transformPoint(
          command.x,
          command.y,
          targetXAnchors,
          targetYAnchors,
          sourceXAnchors,
          sourceYAnchors,
        );
        currentPoint = { x: command.x, y: command.y };
        return { ...command, cx: control.x, cy: control.y, x: point.x, y: point.y };
      }
      case 'A': {
        const startPoint = currentPoint ?? { x: command.x, y: command.y };
        const point = transformPoint(
          command.x,
          command.y,
          targetXAnchors,
          targetYAnchors,
          sourceXAnchors,
          sourceYAnchors,
        );
        const midX = (startPoint.x + command.x) / 2;
        const midY = (startPoint.y + command.y) / 2;
        const scaleX = Math.abs(axisScaleAt(midX, sourceXAnchors, targetXAnchors));
        const scaleY = Math.abs(axisScaleAt(midY, sourceYAnchors, targetYAnchors));
        currentPoint = { x: command.x, y: command.y };
        return {
          ...command,
          rx: command.rx * scaleX,
          ry: command.ry * scaleY,
          ...point,
        };
      }
      case 'Z':
        if (command.x === undefined || command.y === undefined) {
          return command;
        }
        currentPoint = { x: command.x, y: command.y };
        return {
          ...command,
          ...transformPoint(
            command.x,
            command.y,
            targetXAnchors,
            targetYAnchors,
            sourceXAnchors,
            sourceYAnchors,
          ),
        };
    }
  });
}

function commandPoints(command: MotherPathCommand): Array<{ x: number; y: number }> {
  switch (command.mtd) {
    case 'M':
    case 'L':
      return [{ x: command.x, y: command.y }];
    case 'Q':
      return [
        { x: command.cx, y: command.cy },
        { x: command.x, y: command.y },
      ];
    case 'A':
      return [{ x: command.x, y: command.y }];
    case 'Z':
      return command.x !== undefined && command.y !== undefined
        ? [{ x: command.x, y: command.y }]
        : [];
  }
}

export function dlistBounds(dlist: readonly MotherPathCommand[]): FoldingCartonFaceLocalBounds {
  const points = dlist.flatMap(commandPoints);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);

  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

/** Offset the complete outer cut, including the glue flap, by 3 mm.
 * Internal relief cuts after the first closed contour are not bleed boundaries.
 * Preserve real slopes and curves; only trim overlaps at their true intersections.
 */
export function buildFoldingCartonOuterBleedPath(
  transformedCuts: readonly MotherPathCommand[],
): string {
  const firstZIndex = transformedCuts.findIndex((cmd) => cmd.mtd === 'Z');
  const outerOutline =
    firstZIndex >= 0 ? transformedCuts.slice(0, firstZIndex + 1) : transformedCuts;
  return dropGeneralSelfIntersectionLoops(
    buildBleedPathFromCutPath(dlistToPath(outerOutline), 3, []),
  );
}

export function isFoldingCartonFaceInteractive(faceId: FoldingCartonFaceId) {
  return !NON_INTERACTIVE_FOLDING_CARTON_FACES.has(faceId);
}

export function isFoldingCartonFaceSelected(
  faceId: FoldingCartonFaceId,
  selectedPanel: FoldingCartonFaceId | null | undefined,
) {
  if (!selectedPanel) {
    return false;
  }
  if (selectedPanel === faceId) {
    return true;
  }

  return FOLDING_CARTON_LINKED_SELECTION_GROUPS.some(
    (group) => group.includes(faceId) && group.includes(selectedPanel),
  );
}

export function getFoldingCartonMotherGeometry(
  length: number,
  width: number,
  height: number,
): FoldingCartonMotherGeometry {
  const safeLength = Math.max(1, length);
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const targetXAnchors = buildTargetXAnchors(safeLength, safeWidth);
  const targetYAnchors = buildTargetYAnchors(safeLength, safeWidth, safeHeight);

  return {
    faces: TEMPLATE_FACES.map((face) => ({
      id: face.id,
      dlist: transformDlist(face.dlist, targetXAnchors, targetYAnchors),
    })),
    cuts: transformDlist(TEMPLATE_CUTS, targetXAnchors, targetYAnchors),
    folds: TEMPLATE_FOLDS.map(([x1, y1, x2, y2]) => {
      const start = transformPoint(x1, y1, targetXAnchors, targetYAnchors);
      const end = transformPoint(x2, y2, targetXAnchors, targetYAnchors);
      return [start.x, start.y, end.x, end.y] as const;
    }),
    targetXAnchors,
    targetYAnchors,
  };
}

function buildGeometry(length: number, width: number, height: number): FoldingCartonToolGeometry {
  const mother = getFoldingCartonMotherGeometry(length, width, height);

  const pieces = mother.faces.map((face) => {
    const dlist = face.dlist;
    return {
      id: face.id,
      label: getFoldingCartonFaceLabel(face.id),
      d: dlistToPath(dlist),
      outline: dlistToOutline(dlist),
      bounds: dlistBounds(dlist),
      fillable: isFoldingCartonFaceInteractive(face.id),
    };
  });

  const bounds = pieces.reduce<FoldingCartonFaceLocalBounds>(
    (acc, piece) => ({
      minX: Math.min(acc.minX, piece.bounds.minX),
      minY: Math.min(acc.minY, piece.bounds.minY),
      maxX: Math.max(acc.maxX, piece.bounds.maxX),
      maxY: Math.max(acc.maxY, piece.bounds.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );

  const outerBleedPath = buildFoldingCartonOuterBleedPath(mother.cuts);
  return {
    pieces,
    cutPaths: [dlistToPath(mother.cuts)],
    creaseLines: mother.folds,
    outerBleedPath,
    bounds,
  };
}

export function foldingCartonNetSizeMm(length: number, width: number, height: number) {
  const geometry = buildGeometry(length, width, height);
  return {
    width: geometry.bounds.maxX - geometry.bounds.minX,
    height: geometry.bounds.maxY - geometry.bounds.minY,
  };
}

export function getFoldingCartonGeometry(
  length: number,
  width: number,
  height: number,
): FoldingCartonToolGeometry {
  return buildGeometry(length, width, height);
}
