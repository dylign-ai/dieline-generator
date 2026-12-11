import type { MailerDielineFaceId } from '../types';

import {
  getMailerToolGeometry,
  MAILER_BOX_THICKNESS_MM,
  type MailerFaceLocalBounds,
  type MailerToolGeometry,
  type MailerToolPiece,
} from './mailerboxToolDielineData';

export type MailerboxPreviewSurfaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export type MailerboxPreviewMode = 'flat' | 'open' | 'closed';

export type MailerboxFoldGroup =
  | 'bottom'
  | 'side-wall'
  | 'inner-side'
  | 'front-wall'
  | 'back-wall'
  | 'lid'
  | 'lid-side'
  | 'lid-front'
  | 'dust-flap'
  | 'insert-ear';

export type MailerboxFoldAxis = 'x' | 'y' | 'z';

export type MailerboxFoldEdge = 'left' | 'right' | 'top' | 'bottom' | 'none';

export interface MailerboxFoldMetadata {
  faceId: MailerDielineFaceId;
  linkedFaceIds: readonly MailerDielineFaceId[];
  surfaceId: MailerboxPreviewSurfaceId;
  foldGroup: MailerboxFoldGroup;
  parentFaceId: MailerDielineFaceId | null;
  hingeEdge: MailerboxFoldEdge;
  hingeAxis: MailerboxFoldAxis;
  closedAngleDeg: number;
  stackingOrder: number;
}

export interface MailerboxPreviewVertex {
  position: readonly [number, number, number];
  uv: readonly [number, number];
}

export interface MailerboxPreviewEdgeFace {
  vertices: readonly [
    MailerboxPreviewVertex,
    MailerboxPreviewVertex,
    MailerboxPreviewVertex,
    MailerboxPreviewVertex,
  ];
}

export interface MailerboxPreviewSeamBridge extends MailerboxPreviewEdgeFace {
  id: string;
  fromFaceId: MailerDielineFaceId;
  toFaceId: MailerDielineFaceId;
}

export interface MailerboxPreviewFoldState {
  progress: number;
}

export interface MailerboxPreviewFace {
  surfaceId: MailerboxPreviewSurfaceId;
  sourceFaceId: MailerDielineFaceId;
  linkedFaceIds: readonly MailerDielineFaceId[];
  fold: MailerboxFoldMetadata;
  foldState: MailerboxPreviewFoldState;
  visible: boolean;
  vertices: readonly MailerboxPreviewVertex[];
  innerVertices: readonly MailerboxPreviewVertex[];
  edgeFaces: readonly MailerboxPreviewEdgeFace[];
  normal: readonly [number, number, number];
}

export interface MailerboxPreviewModel {
  faces: readonly MailerboxPreviewFace[];
  seamBridges: readonly MailerboxPreviewSeamBridge[];
  textureSizeMm: { width: number; height: number };
  boxSizeMm: { length: number; width: number; height: number };
  boardThicknessMm: number;
}

export type MailerboxPreviewTriangleIndices = readonly number[];

type Vec3 = readonly [number, number, number];

type MailerboxPreviewPieceConfig = {
  fold: MailerboxFoldMetadata;
  foldState: MailerboxPreviewFoldState;
  visible: boolean;
  normal: Vec3;
  position: (point: { x: number; y: number }, bounds: MailerFaceLocalBounds) => Vec3;
};

type MailerboxHorizontalSeamEdge = 'top' | 'bottom';

type MailerboxOpenSeamBridgeDefinition = {
  id: string;
  fromFaceId: MailerDielineFaceId;
  toFaceId: MailerDielineFaceId;
  fromEdge: MailerboxHorizontalSeamEdge;
  toEdge: MailerboxHorizontalSeamEdge;
};

export const DEFAULT_MAILERBOX_BOARD_THICKNESS_MM = MAILER_BOX_THICKNESS_MM;

const MAILERBOX_OPEN_FOLD_STEP_COUNT = 10;

const HIDDEN_CLOSED_MAILERBOX_FACE_IDS = new Set<MailerDielineFaceId>([]);

const MAILERBOX_OPEN_LONG_EDGE_SEAM_BRIDGES: readonly MailerboxOpenSeamBridgeDefinition[] = [
  {
    id: 'top-front-long-edge',
    fromFaceId: 'topLid',
    toFaceId: 'frontOuterPanel',
    fromEdge: 'top',
    toEdge: 'bottom',
  },
  {
    id: 'top-back-long-edge',
    fromFaceId: 'topLid',
    toFaceId: 'backPanel',
    fromEdge: 'bottom',
    toEdge: 'top',
  },
  {
    id: 'bottom-back-long-edge',
    fromFaceId: 'bottomPanel',
    toFaceId: 'backPanel',
    fromEdge: 'top',
    toEdge: 'bottom',
  },
  {
    id: 'bottom-front-long-edge',
    fromFaceId: 'bottomPanel',
    toFaceId: 'frontPanel',
    fromEdge: 'bottom',
    toEdge: 'top',
  },
];

type SemanticMailerFaceId = Exclude<MailerDielineFaceId, `outside-${number}` | `inside-${number}`>;

const MAILERBOX_FOLD_METADATA: ReadonlyArray<
  MailerboxFoldMetadata & { faceId: SemanticMailerFaceId }
> = [
  {
    faceId: 'frontOuterPanel',
    linkedFaceIds: ['topLid', 'frontOuterPanel', 'insertEarLeft', 'insertEarRight'],
    surfaceId: 'front',
    foldGroup: 'lid-front',
    parentFaceId: 'topLid',
    hingeEdge: 'top',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 55,
  },
  {
    faceId: 'insertEarLeft',
    linkedFaceIds: ['topLid', 'frontOuterPanel', 'insertEarLeft', 'insertEarRight'],
    surfaceId: 'left',
    foldGroup: 'insert-ear',
    parentFaceId: 'frontOuterPanel',
    hingeEdge: 'left',
    hingeAxis: 'y',
    closedAngleDeg: 90,
    stackingOrder: 60,
  },
  {
    faceId: 'insertEarRight',
    linkedFaceIds: ['topLid', 'frontOuterPanel', 'insertEarLeft', 'insertEarRight'],
    surfaceId: 'right',
    foldGroup: 'insert-ear',
    parentFaceId: 'frontOuterPanel',
    hingeEdge: 'right',
    hingeAxis: 'y',
    closedAngleDeg: -90,
    stackingOrder: 60,
  },
  {
    faceId: 'closurePanelLeft',
    linkedFaceIds: ['closurePanelLeft', 'topLid'],
    surfaceId: 'left',
    foldGroup: 'lid-side',
    parentFaceId: 'topLid',
    hingeEdge: 'left',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 50,
  },
  {
    faceId: 'topLid',
    linkedFaceIds: ['topLid', 'frontOuterPanel', 'insertEarLeft', 'insertEarRight'],
    surfaceId: 'top',
    foldGroup: 'lid',
    parentFaceId: 'backPanel',
    hingeEdge: 'top',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 45,
  },
  {
    faceId: 'closurePanelRight',
    linkedFaceIds: ['closurePanelRight', 'topLid'],
    surfaceId: 'right',
    foldGroup: 'lid-side',
    parentFaceId: 'topLid',
    hingeEdge: 'right',
    hingeAxis: 'z',
    closedAngleDeg: -90,
    stackingOrder: 50,
  },
  {
    faceId: 'backDustFlapLeft',
    linkedFaceIds: ['backDustFlapLeft'],
    surfaceId: 'left',
    foldGroup: 'dust-flap',
    parentFaceId: 'backPanel',
    hingeEdge: 'left',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 25,
  },
  {
    faceId: 'backPanel',
    linkedFaceIds: ['backPanel'],
    surfaceId: 'back',
    foldGroup: 'back-wall',
    parentFaceId: 'bottomPanel',
    hingeEdge: 'top',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'backDustFlapRight',
    linkedFaceIds: ['backDustFlapRight'],
    surfaceId: 'right',
    foldGroup: 'dust-flap',
    parentFaceId: 'backPanel',
    hingeEdge: 'right',
    hingeAxis: 'z',
    closedAngleDeg: -90,
    stackingOrder: 25,
  },
  {
    faceId: 'outerSideLeft',
    linkedFaceIds: ['outerSideLeft', 'wideBorderLeft', 'leftPanel'],
    surfaceId: 'left',
    foldGroup: 'inner-side',
    parentFaceId: 'wideBorderLeft',
    hingeEdge: 'left',
    hingeAxis: 'z',
    closedAngleDeg: 180,
    stackingOrder: 35,
  },
  {
    faceId: 'wideBorderLeft',
    linkedFaceIds: ['outerSideLeft', 'wideBorderLeft', 'leftPanel'],
    surfaceId: 'left',
    foldGroup: 'inner-side',
    parentFaceId: 'leftPanel',
    hingeEdge: 'left',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 30,
  },
  {
    faceId: 'leftPanel',
    linkedFaceIds: ['outerSideLeft', 'wideBorderLeft', 'leftPanel'],
    surfaceId: 'left',
    foldGroup: 'side-wall',
    parentFaceId: 'bottomPanel',
    hingeEdge: 'left',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'bottomPanel',
    linkedFaceIds: ['bottomPanel'],
    surfaceId: 'bottom',
    foldGroup: 'bottom',
    parentFaceId: null,
    hingeEdge: 'none',
    hingeAxis: 'x',
    closedAngleDeg: 0,
    stackingOrder: 10,
  },
  {
    faceId: 'rightPanel',
    linkedFaceIds: ['outerSideRight', 'wideBorderRight', 'rightPanel'],
    surfaceId: 'right',
    foldGroup: 'side-wall',
    parentFaceId: 'bottomPanel',
    hingeEdge: 'right',
    hingeAxis: 'z',
    closedAngleDeg: -90,
    stackingOrder: 20,
  },
  {
    faceId: 'wideBorderRight',
    linkedFaceIds: ['outerSideRight', 'wideBorderRight', 'rightPanel'],
    surfaceId: 'right',
    foldGroup: 'inner-side',
    parentFaceId: 'rightPanel',
    hingeEdge: 'right',
    hingeAxis: 'z',
    closedAngleDeg: -90,
    stackingOrder: 30,
  },
  {
    faceId: 'outerSideRight',
    linkedFaceIds: ['outerSideRight', 'wideBorderRight', 'rightPanel'],
    surfaceId: 'right',
    foldGroup: 'inner-side',
    parentFaceId: 'wideBorderRight',
    hingeEdge: 'right',
    hingeAxis: 'z',
    closedAngleDeg: 180,
    stackingOrder: 35,
  },
  {
    faceId: 'frontDustFlapLeft',
    linkedFaceIds: ['frontDustFlapLeft'],
    surfaceId: 'left',
    foldGroup: 'dust-flap',
    parentFaceId: 'frontPanel',
    hingeEdge: 'left',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 25,
  },
  {
    faceId: 'frontPanel',
    linkedFaceIds: ['frontPanel'],
    surfaceId: 'front',
    foldGroup: 'front-wall',
    parentFaceId: 'bottomPanel',
    hingeEdge: 'bottom',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'frontDustFlapRight',
    linkedFaceIds: ['frontDustFlapRight'],
    surfaceId: 'right',
    foldGroup: 'dust-flap',
    parentFaceId: 'frontPanel',
    hingeEdge: 'right',
    hingeAxis: 'z',
    closedAngleDeg: -90,
    stackingOrder: 25,
  },
] as const;

type ProjectedPreviewPoint = { index: number; x: number; y: number };

function projectPreviewVertex(
  position: readonly [number, number, number],
  normal: readonly [number, number, number],
): { x: number; y: number } {
  const [nx, ny, nz] = normal.map(Math.abs) as [number, number, number];
  if (nx >= ny && nx >= nz) {
    return { x: position[2], y: position[1] };
  }
  if (ny >= nx && ny >= nz) {
    return { x: position[0], y: position[2] };
  }
  return { x: position[0], y: position[1] };
}

function projectedCross(
  a: ProjectedPreviewPoint,
  b: ProjectedPreviewPoint,
  c: ProjectedPreviewPoint,
): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function projectedArea(points: readonly ProjectedPreviewPoint[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const next = points[(index + 1) % points.length]!;
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}

function simplifyProjectedPolygon(
  points: readonly ProjectedPreviewPoint[],
): ProjectedPreviewPoint[] {
  const simplified: ProjectedPreviewPoint[] = [];
  const epsilon = 1e-8;
  for (const point of points) {
    const previous = simplified[simplified.length - 1];
    if (
      previous &&
      Math.abs(previous.x - point.x) <= epsilon &&
      Math.abs(previous.y - point.y) <= epsilon
    ) {
      continue;
    }
    simplified.push(point);
  }
  if (simplified.length > 1) {
    const first = simplified[0]!;
    const last = simplified[simplified.length - 1]!;
    if (Math.abs(first.x - last.x) <= epsilon && Math.abs(first.y - last.y) <= epsilon) {
      simplified.pop();
    }
  }

  let changed = true;
  while (changed && simplified.length > 3) {
    changed = false;
    for (let index = 0; index < simplified.length; index += 1) {
      const previous = simplified[(index - 1 + simplified.length) % simplified.length]!;
      const current = simplified[index]!;
      const next = simplified[(index + 1) % simplified.length]!;
      if (Math.abs(projectedCross(previous, current, next)) <= epsilon) {
        simplified.splice(index, 1);
        changed = true;
        break;
      }
    }
  }

  return simplified;
}

function isPointInProjectedTriangle(
  point: ProjectedPreviewPoint,
  a: ProjectedPreviewPoint,
  b: ProjectedPreviewPoint,
  c: ProjectedPreviewPoint,
): boolean {
  const epsilon = 1e-8;
  const ab = projectedCross(a, b, point);
  const bc = projectedCross(b, c, point);
  const ca = projectedCross(c, a, point);
  return ab >= -epsilon && bc >= -epsilon && ca >= -epsilon;
}

function triangulateProjectedPolygon(points: readonly ProjectedPreviewPoint[]): number[] {
  if (points.length < 3) {
    return [];
  }
  if (points.length === 3) {
    return points.map((point) => point.index);
  }

  const remaining = projectedArea(points) >= 0 ? [...points] : [...points].reverse();
  const triangles: number[] = [];
  let guard = 0;

  while (remaining.length > 3 && guard < points.length * points.length) {
    guard += 1;
    let earIndex = -1;
    for (let index = 0; index < remaining.length; index += 1) {
      const previous = remaining[(index - 1 + remaining.length) % remaining.length]!;
      const current = remaining[index]!;
      const next = remaining[(index + 1) % remaining.length]!;
      if (projectedCross(previous, current, next) <= 1e-8) {
        continue;
      }

      const containsPoint = remaining.some((point, pointIndex) => {
        if (
          pointIndex === index ||
          pointIndex === (index - 1 + remaining.length) % remaining.length ||
          pointIndex === (index + 1) % remaining.length
        ) {
          return false;
        }
        return isPointInProjectedTriangle(point, previous, current, next);
      });
      if (containsPoint) {
        continue;
      }

      earIndex = index;
      triangles.push(previous.index, current.index, next.index);
      break;
    }

    if (earIndex < 0) {
      break;
    }
    remaining.splice(earIndex, 1);
  }

  if (remaining.length === 3) {
    triangles.push(remaining[0]!.index, remaining[1]!.index, remaining[2]!.index);
  }

  if (triangles.length === 0) {
    for (let index = 1; index < points.length - 1; index += 1) {
      triangles.push(points[0]!.index, points[index]!.index, points[index + 1]!.index);
    }
  }

  return triangles;
}

function triangleNormalDot(
  previewFace: MailerboxPreviewFace,
  aIndex: number,
  bIndex: number,
  cIndex: number,
): number {
  const a = previewFace.vertices[aIndex]!.position;
  const b = previewFace.vertices[bIndex]!.position;
  const c = previewFace.vertices[cIndex]!.position;
  const ab: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac: [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const normal: [number, number, number] = [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ];
  return (
    normal[0] * previewFace.normal[0] +
    normal[1] * previewFace.normal[1] +
    normal[2] * previewFace.normal[2]
  );
}

export function getMailerboxPreviewTriangleIndices(
  previewFace: MailerboxPreviewFace,
): MailerboxPreviewTriangleIndices {
  const projected = simplifyProjectedPolygon(
    previewFace.vertices.map((vertex, index) => ({
      index,
      ...projectPreviewVertex(vertex.position, previewFace.normal),
    })),
  );
  const triangles = triangulateProjectedPolygon(projected);
  const oriented: number[] = [];

  for (let index = 0; index < triangles.length; index += 3) {
    const a = triangles[index]!;
    const b = triangles[index + 1]!;
    const c = triangles[index + 2]!;
    if (triangleNormalDot(previewFace, a, b, c) >= 0) {
      oriented.push(a, b, c);
    } else {
      oriented.push(a, c, b);
    }
  }

  return oriented;
}

function boundsWidth(bounds: MailerFaceLocalBounds): number {
  return bounds.maxX - bounds.minX;
}

function boundsHeight(bounds: MailerFaceLocalBounds): number {
  return bounds.maxY - bounds.minY;
}

function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaleVec3(vector: Vec3, scale: number): Vec3 {
  return [vector[0] * scale, vector[1] * scale, vector[2] * scale];
}

function normalizeVec3(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 1e-8) {
    return [0, 0, 1];
  }
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function rectPoints(bounds: MailerFaceLocalBounds): Array<{ x: number; y: number }> {
  return [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];
}

function findPiece(geometry: MailerToolGeometry, faceId: MailerDielineFaceId): MailerToolPiece {
  const piece = geometry.pieces.find((entry) => entry.id === faceId);
  if (!piece) {
    throw new Error(`Missing Mailerbox face geometry for ${faceId}.`);
  }
  return piece;
}

function makeUv(
  point: { x: number; y: number },
  geometryBounds: MailerFaceLocalBounds,
  textureSizeMm: { width: number; height: number },
): readonly [number, number] {
  return [
    (point.x - geometryBounds.minX) / textureSizeMm.width,
    1 - (point.y - geometryBounds.minY) / textureSizeMm.height,
  ];
}

export function resolveMailerboxBoardThicknessMm(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return DEFAULT_MAILERBOX_BOARD_THICKNESS_MM;
  }
  return Math.max(0, value);
}

export function resolveMailerboxOpenFoldProgress(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 1;
  }
  return Math.min(1, Math.max(0, value));
}

function offsetPositionByThickness(
  position: readonly [number, number, number],
  normal: readonly [number, number, number],
  thicknessMm: number,
): readonly [number, number, number] {
  return [
    position[0] - normal[0] * thicknessMm,
    position[1] - normal[1] * thicknessMm,
    position[2] - normal[2] * thicknessMm,
  ];
}

function buildInnerVertices(
  vertices: readonly MailerboxPreviewVertex[],
  normal: readonly [number, number, number],
  thicknessMm: number,
): readonly MailerboxPreviewVertex[] {
  return vertices.map((vertex) => ({
    position: offsetPositionByThickness(vertex.position, normal, thicknessMm),
    uv: vertex.uv,
  }));
}

function isPointOnSegment(
  point: { x: number; y: number },
  segment: readonly [number, number, number, number],
): boolean {
  const epsilon = 0.001;
  const [x1, y1, x2, y2] = segment;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length <= epsilon) {
    return false;
  }

  const cross = (point.x - x1) * dy - (point.y - y1) * dx;
  if (Math.abs(cross) > epsilon * length) {
    return false;
  }

  const dot = (point.x - x1) * dx + (point.y - y1) * dy;
  return dot >= -epsilon && dot <= length * length + epsilon;
}

function isCreaseEdge(
  start: { x: number; y: number },
  end: { x: number; y: number },
  creaseLines: ReadonlyArray<readonly [number, number, number, number]>,
): boolean {
  return creaseLines.some(
    (creaseLine) => isPointOnSegment(start, creaseLine) && isPointOnSegment(end, creaseLine),
  );
}

function buildEdgeFaces(
  vertices: readonly MailerboxPreviewVertex[],
  innerVertices: readonly MailerboxPreviewVertex[],
  outline: ReadonlyArray<{ x: number; y: number }>,
  creaseLines: ReadonlyArray<readonly [number, number, number, number]>,
): readonly MailerboxPreviewEdgeFace[] {
  if (vertices.length < 2 || innerVertices.length !== vertices.length) {
    return [];
  }

  return vertices.flatMap((outerStart, index) => {
    const nextIndex = (index + 1) % vertices.length;
    const outlineStart = outline[index]!;
    const outlineEnd = outline[nextIndex]!;
    if (isCreaseEdge(outlineStart, outlineEnd, creaseLines)) {
      return [];
    }
    return {
      vertices: [
        outerStart,
        vertices[nextIndex]!,
        innerVertices[nextIndex]!,
        innerVertices[index]!,
      ],
    };
  });
}

function getFoldMetadata(faceId: MailerDielineFaceId): MailerboxFoldMetadata {
  const fold = MAILERBOX_FOLD_METADATA.find((entry) => entry.faceId === faceId);
  if (!fold) {
    throw new Error(`Missing Mailerbox fold metadata for ${faceId}.`);
  }
  return fold;
}

function resolveOpenDustFlapLayerOffsetMm(
  faceId: MailerDielineFaceId,
  boardThicknessMm: number,
): number {
  switch (faceId) {
    case 'backDustFlapLeft':
    case 'backDustFlapRight':
    case 'frontDustFlapLeft':
    case 'frontDustFlapRight':
      return boardThicknessMm / 2;
    default:
      return 0;
  }
}

function resolveOpenOuterSideBottomClearanceOffsetMm(
  faceId: MailerDielineFaceId,
  boardThicknessMm: number,
  progress: number,
): number {
  switch (faceId) {
    case 'outerSideLeft':
    case 'outerSideRight':
      return (boardThicknessMm / 2) * resolveMailerboxOpenStepProgress(progress, 7);
    default:
      return 0;
  }
}

function createFoldState(progress: number): MailerboxPreviewFoldState {
  return { progress };
}

function resolveFoldProgress(fold: MailerboxFoldMetadata, mode: MailerboxPreviewMode): number {
  if (mode === 'flat') {
    return 0;
  }
  if (mode === 'closed') {
    return 1;
  }
  if (fold.foldGroup === 'lid') {
    return 0.5;
  }
  if (fold.foldGroup === 'lid-front' || fold.foldGroup === 'lid-side') {
    return 0.5;
  }
  return 1;
}

function resolveFaceVisibility(faceId: MailerDielineFaceId, mode: MailerboxPreviewMode): boolean {
  if (mode === 'flat' || mode === 'open') {
    return true;
  }
  return !HIDDEN_CLOSED_MAILERBOX_FACE_IDS.has(faceId);
}

type MailerboxFoldEngineContext = {
  length: number;
  width: number;
  height: number;
  boardThicknessMm: number;
  bottomBounds: MailerFaceLocalBounds;
  topLidBounds: MailerFaceLocalBounds;
  frontOuterBounds: MailerFaceLocalBounds;
  backBounds: MailerFaceLocalBounds;
  frontBounds: MailerFaceLocalBounds;
  leftBounds: MailerFaceLocalBounds;
  rightBounds: MailerFaceLocalBounds;
  wideBorderLeftBounds: MailerFaceLocalBounds;
  wideBorderRightBounds: MailerFaceLocalBounds;
  outerSideLeftBounds: MailerFaceLocalBounds;
  outerSideRightBounds: MailerFaceLocalBounds;
};

function createClosedPieceConfig(
  faceId: SemanticMailerFaceId,
  context: MailerboxFoldEngineContext,
): MailerboxPreviewPieceConfig {
  const {
    length,
    width,
    height,
    boardThicknessMm,
    bottomBounds,
    topLidBounds,
    backBounds,
    frontBounds,
    leftBounds,
    rightBounds,
  } = context;
  const fold = getFoldMetadata(faceId);
  const foldState = createFoldState(resolveFoldProgress(fold, 'closed'));
  const visible = resolveFaceVisibility(faceId, 'closed');
  const xFromBottom = (point: { x: number }, bounds = bottomBounds) =>
    point.x - (bounds.minX + bounds.maxX) / 2;
  const zFromBottomY = (point: { y: number }, bounds = bottomBounds) =>
    -width / 2 + ((point.y - bounds.minY) / boundsHeight(bounds)) * width;
  const zFromTopLidY = (point: { y: number }, bounds = topLidBounds) =>
    -width / 2 + ((bounds.maxY - point.y) / boundsHeight(bounds)) * width;
  const wallYFromBounds = (point: { y: number }, bounds: MailerFaceLocalBounds) =>
    height / 2 - ((point.y - bounds.minY) / boundsHeight(bounds)) * height;
  const wallYFromX = (point: { x: number }, bounds: MailerFaceLocalBounds) =>
    height / 2 - ((point.x - bounds.minX) / boundsWidth(bounds)) * height;

  switch (faceId) {
    case 'bottomPanel':
      return {
        fold,
        foldState,
        visible,
        normal: [0, -1, 0],
        position: (point) => [xFromBottom(point), -height / 2, zFromBottomY(point)],
      };
    case 'backPanel':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, -1],
        position: (point) => [
          xFromBottom(point, backBounds),
          wallYFromBounds(point, backBounds),
          -width / 2,
        ],
      };
    case 'frontPanel':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, 1],
        position: (point) => [
          xFromBottom(point, frontBounds),
          wallYFromBounds(point, frontBounds),
          width / 2,
        ],
      };
    case 'leftPanel':
      return {
        fold,
        foldState,
        visible,
        normal: [-1, 0, 0],
        position: (point) => [
          -length / 2,
          wallYFromX(point, leftBounds),
          zFromBottomY(point, leftBounds),
        ],
      };
    case 'rightPanel':
      return {
        fold,
        foldState,
        visible,
        normal: [1, 0, 0],
        position: (point) => [
          length / 2,
          wallYFromX(point, rightBounds),
          zFromBottomY(point, rightBounds),
        ],
      };
    case 'topLid':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 1, 0],
        position: (point) => [
          xFromBottom(point, topLidBounds),
          height / 2 + boardThicknessMm,
          zFromTopLidY(point),
        ],
      };
    case 'frontOuterPanel':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, 1],
        position: (point, bounds) => [
          xFromBottom(point, bounds),
          height / 2 - ((point.y - bounds.minY) / boundsHeight(bounds)) * height,
          width / 2 + boardThicknessMm,
        ],
      };
    case 'closurePanelLeft':
    case 'backDustFlapLeft':
    case 'frontDustFlapLeft':
    case 'wideBorderLeft':
    case 'outerSideLeft':
    case 'insertEarLeft':
      return {
        fold,
        foldState,
        visible,
        normal: [-1, 0, 0],
        position: (point, bounds) => [
          -length / 2 - (faceId === 'outerSideLeft' ? boardThicknessMm : 0),
          wallYFromX(point, bounds),
          zFromBottomY(point, bounds),
        ],
      };
    case 'closurePanelRight':
    case 'backDustFlapRight':
    case 'frontDustFlapRight':
    case 'wideBorderRight':
    case 'outerSideRight':
    case 'insertEarRight':
      return {
        fold,
        foldState,
        visible,
        normal: [1, 0, 0],
        position: (point, bounds) => [
          length / 2 + (faceId === 'outerSideRight' ? boardThicknessMm : 0),
          wallYFromX(point, bounds),
          zFromBottomY(point, bounds),
        ],
      };
  }
}

function createFlatPieceConfig(
  fold: MailerboxFoldMetadata,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
): MailerboxPreviewPieceConfig {
  return {
    fold,
    foldState: createFoldState(resolveFoldProgress(fold, 'flat')),
    visible: resolveFaceVisibility(fold.faceId, 'flat'),
    normal: [0, 0, 1],
    position: toFlatPosition,
  };
}

type MailerboxOpenFoldRotation = {
  step: number;
  angleRad: number;
  start: Vec3;
  end: Vec3;
};

type AppliedMailerboxOpenFoldRotation = MailerboxOpenFoldRotation & {
  effectiveAngleRad: number;
};

function rotateVec3AroundAxis(vector: Vec3, axis: Vec3, angleRad: number): Vec3 {
  if (Math.abs(angleRad) <= 1e-8) {
    return vector;
  }
  const unitAxis = normalizeVec3(axis);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const cross: Vec3 = [
    unitAxis[1] * vector[2] - unitAxis[2] * vector[1],
    unitAxis[2] * vector[0] - unitAxis[0] * vector[2],
    unitAxis[0] * vector[1] - unitAxis[1] * vector[0],
  ];
  const dot = unitAxis[0] * vector[0] + unitAxis[1] * vector[1] + unitAxis[2] * vector[2];
  return [
    vector[0] * cos + cross[0] * sin + unitAxis[0] * dot * (1 - cos),
    vector[1] * cos + cross[1] * sin + unitAxis[1] * dot * (1 - cos),
    vector[2] * cos + cross[2] * sin + unitAxis[2] * dot * (1 - cos),
  ];
}

function rotatePointAroundLine(point: Vec3, start: Vec3, end: Vec3, angleRad: number): Vec3 {
  const axis = normalizeVec3([end[0] - start[0], end[1] - start[1], end[2] - start[2]]);
  const relative = [point[0] - start[0], point[1] - start[1], point[2] - start[2]] as Vec3;
  const rotated = rotateVec3AroundAxis(relative, axis, angleRad);
  return [start[0] + rotated[0], start[1] + rotated[1], start[2] + rotated[2]];
}

function resolveMailerboxOpenStepProgress(progress: number, step: number): number {
  return Math.min(1, Math.max(0, progress * MAILERBOX_OPEN_FOLD_STEP_COUNT - (step - 1)));
}

function applyMailerboxOpenFoldRotationsToPoint(
  point: Vec3,
  rotations: ReadonlyArray<MailerboxOpenFoldRotation | AppliedMailerboxOpenFoldRotation>,
  progress: number,
): Vec3 {
  let current = point;
  const applied: AppliedMailerboxOpenFoldRotation[] = [];
  for (const rotation of rotations) {
    const stepProgress = resolveMailerboxOpenStepProgress(progress, rotation.step);
    const effectiveAngleRad =
      'effectiveAngleRad' in rotation
        ? rotation.effectiveAngleRad
        : rotation.angleRad * stepProgress;
    const start = applyMailerboxOpenFoldRotationsToPoint(rotation.start, applied, 1);
    const end = applyMailerboxOpenFoldRotationsToPoint(rotation.end, applied, 1);
    current = rotatePointAroundLine(current, start, end, effectiveAngleRad);
    applied.push({ ...rotation, effectiveAngleRad });
  }
  return current;
}

function applyMailerboxOpenFoldRotationsToNormal(
  normal: Vec3,
  rotations: ReadonlyArray<MailerboxOpenFoldRotation | AppliedMailerboxOpenFoldRotation>,
  progress: number,
): Vec3 {
  let current = normal;
  const applied: AppliedMailerboxOpenFoldRotation[] = [];
  for (const rotation of rotations) {
    const stepProgress = resolveMailerboxOpenStepProgress(progress, rotation.step);
    const effectiveAngleRad =
      'effectiveAngleRad' in rotation
        ? rotation.effectiveAngleRad
        : rotation.angleRad * stepProgress;
    const start = applyMailerboxOpenFoldRotationsToPoint(rotation.start, applied, 1);
    const end = applyMailerboxOpenFoldRotationsToPoint(rotation.end, applied, 1);
    current = rotateVec3AroundAxis(
      current,
      [end[0] - start[0], end[1] - start[1], end[2] - start[2]],
      effectiveAngleRad,
    );
    applied.push({ ...rotation, effectiveAngleRad });
  }
  return normalizeVec3(current);
}

function makeFlatHingeLine(
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
  start: { x: number; y: number },
  end: { x: number; y: number },
): { start: Vec3; end: Vec3 } {
  return {
    start: toFlatPosition(start),
    end: toFlatPosition(end),
  };
}

type MailerboxOpenRotationKey =
  | 'lidGroup'
  | 'frontOuterIn'
  | 'closureLeftIn'
  | 'closureRightIn'
  | 'insertEarLeftIn'
  | 'insertEarRightIn'
  | 'bottomGroup'
  | 'backDustLeft'
  | 'backDustRight'
  | 'frontGroup'
  | 'frontDustLeft'
  | 'frontDustRight'
  | 'leftSideGroup'
  | 'rightSideGroup'
  | 'leftInnerSideGroup'
  | 'rightInnerSideGroup'
  | 'leftOuterSide'
  | 'rightOuterSide'
  | 'leftOuterToWideBorder'
  | 'rightOuterToWideBorder';

function createMailerboxOpenFoldRotations(
  context: MailerboxFoldEngineContext,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
): Record<MailerboxOpenRotationKey, MailerboxOpenFoldRotation> {
  const {
    bottomBounds,
    topLidBounds,
    frontOuterBounds,
    backBounds,
    frontBounds,
    leftBounds,
    rightBounds,
    wideBorderLeftBounds,
    wideBorderRightBounds,
    outerSideLeftBounds,
    outerSideRightBounds,
  } = context;
  const rotation = (
    key: string,
    step: number,
    angleDeg: number,
    start: { x: number; y: number },
    end: { x: number; y: number },
  ): [string, MailerboxOpenFoldRotation] => {
    const hinge = makeFlatHingeLine(toFlatPosition, start, end);
    return [key, { step, angleRad: (angleDeg * Math.PI) / 180, ...hinge }];
  };

  return Object.fromEntries([
    rotation(
      'lidGroup',
      9,
      90,
      { x: topLidBounds.minX, y: topLidBounds.maxY },
      { x: topLidBounds.maxX, y: topLidBounds.maxY },
    ),
    rotation(
      'frontOuterIn',
      10,
      90,
      { x: topLidBounds.minX, y: topLidBounds.minY },
      { x: topLidBounds.maxX, y: topLidBounds.minY },
    ),
    rotation(
      'closureLeftIn',
      8,
      90,
      { x: topLidBounds.minX, y: topLidBounds.maxY },
      { x: topLidBounds.minX, y: topLidBounds.minY },
    ),
    rotation(
      'closureRightIn',
      8,
      -90,
      { x: topLidBounds.maxX, y: topLidBounds.maxY },
      { x: topLidBounds.maxX, y: topLidBounds.minY },
    ),
    rotation(
      'insertEarLeftIn',
      8,
      90,
      { x: frontOuterBounds.minX, y: frontOuterBounds.maxY },
      { x: frontOuterBounds.minX, y: frontOuterBounds.minY },
    ),
    rotation(
      'insertEarRightIn',
      8,
      -90,
      { x: frontOuterBounds.maxX, y: frontOuterBounds.maxY },
      { x: frontOuterBounds.maxX, y: frontOuterBounds.minY },
    ),
    rotation(
      'bottomGroup',
      1,
      -90,
      { x: bottomBounds.minX, y: bottomBounds.minY },
      { x: bottomBounds.maxX, y: bottomBounds.minY },
    ),
    rotation(
      'backDustLeft',
      2,
      90,
      { x: backBounds.minX, y: backBounds.maxY },
      { x: backBounds.minX, y: backBounds.minY },
    ),
    rotation(
      'backDustRight',
      2,
      -90,
      { x: backBounds.maxX, y: backBounds.maxY },
      { x: backBounds.maxX, y: backBounds.minY },
    ),
    rotation(
      'frontGroup',
      3,
      -90,
      { x: frontBounds.minX, y: frontBounds.minY },
      { x: frontBounds.maxX, y: frontBounds.minY },
    ),
    rotation(
      'frontDustLeft',
      4,
      90,
      { x: frontBounds.minX, y: frontBounds.maxY },
      { x: frontBounds.minX, y: frontBounds.minY },
    ),
    rotation(
      'frontDustRight',
      4,
      -90,
      { x: frontBounds.maxX, y: frontBounds.maxY },
      { x: frontBounds.maxX, y: frontBounds.minY },
    ),
    rotation(
      'leftSideGroup',
      5,
      90,
      { x: leftBounds.maxX, y: leftBounds.maxY },
      { x: leftBounds.maxX, y: leftBounds.minY },
    ),
    rotation(
      'rightSideGroup',
      5,
      -90,
      { x: rightBounds.minX, y: rightBounds.maxY },
      { x: rightBounds.minX, y: rightBounds.minY },
    ),
    rotation(
      'leftInnerSideGroup',
      6,
      90,
      { x: leftBounds.minX, y: leftBounds.maxY },
      { x: leftBounds.minX, y: leftBounds.minY },
    ),
    rotation(
      'rightInnerSideGroup',
      6,
      -90,
      { x: rightBounds.maxX, y: rightBounds.maxY },
      { x: rightBounds.maxX, y: rightBounds.minY },
    ),
    rotation(
      'leftOuterSide',
      7,
      -90,
      { x: outerSideLeftBounds.maxX, y: outerSideLeftBounds.maxY },
      { x: outerSideLeftBounds.maxX, y: outerSideLeftBounds.minY },
    ),
    rotation(
      'rightOuterSide',
      7,
      90,
      { x: outerSideRightBounds.minX, y: outerSideRightBounds.maxY },
      { x: outerSideRightBounds.minX, y: outerSideRightBounds.minY },
    ),
    rotation(
      'leftOuterToWideBorder',
      7,
      90,
      { x: wideBorderLeftBounds.minX, y: wideBorderLeftBounds.maxY },
      { x: wideBorderLeftBounds.minX, y: wideBorderLeftBounds.minY },
    ),
    rotation(
      'rightOuterToWideBorder',
      7,
      -90,
      { x: wideBorderRightBounds.maxX, y: wideBorderRightBounds.maxY },
      { x: wideBorderRightBounds.maxX, y: wideBorderRightBounds.minY },
    ),
  ]) as Record<MailerboxOpenRotationKey, MailerboxOpenFoldRotation>;
}

function getMailerboxOpenFoldSequence(
  faceId: MailerDielineFaceId,
  rotations: Record<MailerboxOpenRotationKey, MailerboxOpenFoldRotation>,
): readonly MailerboxOpenFoldRotation[] {
  switch (faceId) {
    case 'topLid':
      return [rotations.lidGroup];
    case 'frontOuterPanel':
      return [rotations.lidGroup, rotations.frontOuterIn];
    case 'insertEarLeft':
      return [rotations.lidGroup, rotations.frontOuterIn, rotations.insertEarLeftIn];
    case 'insertEarRight':
      return [rotations.lidGroup, rotations.frontOuterIn, rotations.insertEarRightIn];
    case 'closurePanelLeft':
      return [rotations.lidGroup, rotations.closureLeftIn];
    case 'closurePanelRight':
      return [rotations.lidGroup, rotations.closureRightIn];
    case 'bottomPanel':
      return [rotations.bottomGroup];
    case 'backDustFlapLeft':
      return [rotations.backDustLeft];
    case 'backDustFlapRight':
      return [rotations.backDustRight];
    case 'frontPanel':
      return [rotations.bottomGroup, rotations.frontGroup];
    case 'frontDustFlapLeft':
      return [rotations.bottomGroup, rotations.frontGroup, rotations.frontDustLeft];
    case 'frontDustFlapRight':
      return [rotations.bottomGroup, rotations.frontGroup, rotations.frontDustRight];
    case 'leftPanel':
      return [rotations.bottomGroup, rotations.leftSideGroup];
    case 'rightPanel':
      return [rotations.bottomGroup, rotations.rightSideGroup];
    case 'wideBorderLeft':
      return [rotations.bottomGroup, rotations.leftSideGroup, rotations.leftInnerSideGroup];
    case 'wideBorderRight':
      return [rotations.bottomGroup, rotations.rightSideGroup, rotations.rightInnerSideGroup];
    case 'outerSideLeft':
      return [
        rotations.bottomGroup,
        rotations.leftSideGroup,
        rotations.leftInnerSideGroup,
        rotations.leftOuterToWideBorder,
      ];
    case 'outerSideRight':
      return [
        rotations.bottomGroup,
        rotations.rightSideGroup,
        rotations.rightInnerSideGroup,
        rotations.rightOuterToWideBorder,
      ];
    default:
      return [];
  }
}

function createOpenPieceConfig(
  fold: MailerboxFoldMetadata,
  context: MailerboxFoldEngineContext,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
  progress: number,
): MailerboxPreviewPieceConfig {
  const flatConfig = createFlatPieceConfig(fold, toFlatPosition);
  const rotations = createMailerboxOpenFoldRotations(context, toFlatPosition);
  const sequence = getMailerboxOpenFoldSequence(fold.faceId, rotations);
  const normal = applyMailerboxOpenFoldRotationsToNormal(flatConfig.normal, sequence, progress);
  const dustFlapLayerOffsetMm = resolveOpenDustFlapLayerOffsetMm(
    fold.faceId,
    context.boardThicknessMm,
  );
  const outerSideBottomClearanceOffsetMm = resolveOpenOuterSideBottomClearanceOffsetMm(
    fold.faceId,
    context.boardThicknessMm,
    progress,
  );
  const layerOffset = addVec3(scaleVec3(normal, dustFlapLayerOffsetMm), [
    0,
    outerSideBottomClearanceOffsetMm,
    0,
  ]);
  return {
    fold,
    foldState: createFoldState(progress),
    visible: resolveFaceVisibility(fold.faceId, 'open'),
    normal,
    position: (point, bounds) => {
      const position = applyMailerboxOpenFoldRotationsToPoint(
        flatConfig.position(point, bounds),
        sequence,
        progress,
      );
      return addVec3(position, layerOffset);
    },
  };
}

function horizontalSeamY(bounds: MailerFaceLocalBounds, edge: MailerboxHorizontalSeamEdge): number {
  return edge === 'top' ? bounds.minY : bounds.maxY;
}

function makeBridgeVertex(position: Vec3): MailerboxPreviewVertex {
  return {
    position,
    uv: [0, 0],
  };
}

function buildOpenLongEdgeSeamBridge(
  definition: MailerboxOpenSeamBridgeDefinition,
  pieceByFaceId: ReadonlyMap<MailerDielineFaceId, MailerToolPiece>,
  configByFaceId: ReadonlyMap<MailerDielineFaceId, MailerboxPreviewPieceConfig>,
  boardThicknessMm: number,
): MailerboxPreviewSeamBridge | null {
  const fromPiece = pieceByFaceId.get(definition.fromFaceId);
  const toPiece = pieceByFaceId.get(definition.toFaceId);
  const fromConfig = configByFaceId.get(definition.fromFaceId);
  const toConfig = configByFaceId.get(definition.toFaceId);
  if (!fromPiece || !toPiece || !fromConfig || !toConfig) {
    return null;
  }

  const xStart = Math.max(fromPiece.bounds.minX, toPiece.bounds.minX);
  const xEnd = Math.min(fromPiece.bounds.maxX, toPiece.bounds.maxX);
  if (xEnd - xStart <= 0.001) {
    return null;
  }

  const fromStart = { x: xStart, y: horizontalSeamY(fromPiece.bounds, definition.fromEdge) };
  const fromEnd = { x: xEnd, y: fromStart.y };
  const toStart = { x: xStart, y: horizontalSeamY(toPiece.bounds, definition.toEdge) };
  const toEnd = { x: xEnd, y: toStart.y };

  const fromInnerStart = offsetPositionByThickness(
    fromConfig.position(fromStart, fromPiece.bounds),
    fromConfig.normal,
    boardThicknessMm,
  );
  const fromInnerEnd = offsetPositionByThickness(
    fromConfig.position(fromEnd, fromPiece.bounds),
    fromConfig.normal,
    boardThicknessMm,
  );
  const toInnerStart = offsetPositionByThickness(
    toConfig.position(toStart, toPiece.bounds),
    toConfig.normal,
    boardThicknessMm,
  );
  const toInnerEnd = offsetPositionByThickness(
    toConfig.position(toEnd, toPiece.bounds),
    toConfig.normal,
    boardThicknessMm,
  );

  return {
    id: definition.id,
    fromFaceId: definition.fromFaceId,
    toFaceId: definition.toFaceId,
    vertices: [
      makeBridgeVertex(fromInnerStart),
      makeBridgeVertex(fromInnerEnd),
      makeBridgeVertex(toInnerEnd),
      makeBridgeVertex(toInnerStart),
    ],
  };
}

function buildOpenLongEdgeSeamBridges(
  mode: MailerboxPreviewMode,
  pieceByFaceId: ReadonlyMap<MailerDielineFaceId, MailerToolPiece>,
  configByFaceId: ReadonlyMap<MailerDielineFaceId, MailerboxPreviewPieceConfig>,
  boardThicknessMm: number,
): readonly MailerboxPreviewSeamBridge[] {
  if (mode !== 'open') {
    return [];
  }

  return MAILERBOX_OPEN_LONG_EDGE_SEAM_BRIDGES.flatMap((definition) => {
    const bridge = buildOpenLongEdgeSeamBridge(
      definition,
      pieceByFaceId,
      configByFaceId,
      boardThicknessMm,
    );
    return bridge ? [bridge] : [];
  });
}

export function buildMailerboxPreviewModel(
  length: number,
  width: number,
  height: number,
  mode: MailerboxPreviewMode = 'closed',
  boardThicknessMm?: number | null,
  openFoldProgress?: number | null,
): MailerboxPreviewModel {
  const resolvedBoardThicknessMm = resolveMailerboxBoardThicknessMm(boardThicknessMm);
  const resolvedOpenFoldProgress = resolveMailerboxOpenFoldProgress(openFoldProgress);
  const geometry = getMailerToolGeometry(length, width, height, resolvedBoardThicknessMm);
  const bottomPiece = findPiece(geometry, 'bottomPanel');
  const topLidPiece = findPiece(geometry, 'topLid');
  const frontOuterPiece = findPiece(geometry, 'frontOuterPanel');
  const backPiece = findPiece(geometry, 'backPanel');
  const frontPiece = findPiece(geometry, 'frontPanel');
  const leftPiece = findPiece(geometry, 'leftPanel');
  const rightPiece = findPiece(geometry, 'rightPanel');
  const wideBorderLeftPiece = findPiece(geometry, 'wideBorderLeft');
  const wideBorderRightPiece = findPiece(geometry, 'wideBorderRight');
  const outerSideLeftPiece = findPiece(geometry, 'outerSideLeft');
  const outerSideRightPiece = findPiece(geometry, 'outerSideRight');
  const geometryWidth = geometry.bounds.maxX - geometry.bounds.minX;
  const geometryHeight = geometry.bounds.maxY - geometry.bounds.minY;
  const textureSizeMm = {
    width: Math.max(80, geometryWidth),
    height: Math.max(80, geometryHeight),
  };
  const flatCenterX = geometry.bounds.minX + textureSizeMm.width / 2;
  const flatCenterY = geometry.bounds.minY + textureSizeMm.height / 2;

  const toFlatPosition = (point: { x: number; y: number }): readonly [number, number, number] => [
    point.x - flatCenterX,
    flatCenterY - point.y,
    0,
  ];

  const context: MailerboxFoldEngineContext = {
    length,
    width,
    height,
    boardThicknessMm: resolvedBoardThicknessMm,
    bottomBounds: bottomPiece.bounds,
    topLidBounds: topLidPiece.bounds,
    frontOuterBounds: frontOuterPiece.bounds,
    backBounds: backPiece.bounds,
    frontBounds: frontPiece.bounds,
    leftBounds: leftPiece.bounds,
    rightBounds: rightPiece.bounds,
    wideBorderLeftBounds: wideBorderLeftPiece.bounds,
    wideBorderRightBounds: wideBorderRightPiece.bounds,
    outerSideLeftBounds: outerSideLeftPiece.bounds,
    outerSideRightBounds: outerSideRightPiece.bounds,
  };
  const pieceConfigs = MAILERBOX_FOLD_METADATA.map((fold) =>
    mode === 'flat'
      ? createFlatPieceConfig(fold, toFlatPosition)
      : mode === 'open'
        ? createOpenPieceConfig(fold, context, toFlatPosition, resolvedOpenFoldProgress)
        : createClosedPieceConfig(fold.faceId, context),
  );
  const pieceByFaceId = new Map(geometry.pieces.map((piece) => [piece.id, piece]));
  const configByFaceId = new Map(pieceConfigs.map((config) => [config.fold.faceId, config]));
  const seamBridges = buildOpenLongEdgeSeamBridges(
    mode,
    pieceByFaceId,
    configByFaceId,
    resolvedBoardThicknessMm,
  );

  const faces = pieceConfigs.map((config) => {
    const piece = findPiece(geometry, config.fold.faceId);
    const outline = piece.outline.length >= 3 ? piece.outline : rectPoints(piece.bounds);
    const vertices: MailerboxPreviewFace['vertices'] = outline.map((point) => ({
      position: config.position(point, piece.bounds),
      uv: makeUv(point, geometry.bounds, textureSizeMm),
    }));
    const innerVertices = buildInnerVertices(vertices, config.normal, resolvedBoardThicknessMm);
    const edgeFaces = buildEdgeFaces(vertices, innerVertices, outline, geometry.creaseLines);

    return {
      surfaceId: config.fold.surfaceId,
      sourceFaceId: config.fold.faceId,
      linkedFaceIds: config.fold.linkedFaceIds,
      fold: config.fold,
      foldState: config.foldState,
      visible: config.visible,
      vertices,
      innerVertices,
      edgeFaces,
      normal: config.normal,
    };
  });

  return {
    faces,
    seamBridges,
    textureSizeMm,
    boxSizeMm: { length, width, height },
    boardThicknessMm: resolvedBoardThicknessMm,
  };
}
