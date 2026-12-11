/**
 * Folding Carton 程序化 3D 预览模型（运动学执行 + 网格重建）。
 *
 * 模块拆分（调参 / 结构优先看这些文件）：
 *   foldingCarton/previewTypes.ts              — 共享类型
 *   foldingCarton/foldMetadata.ts              — 三种 style 折叠树 + 胶对
 *   foldingCarton/motion/snapLockBottomMotion.ts — Snap 整面角 / 舌尖 / inset
 *   foldingCarton/motion/autoLockBottomMotion.ts — Auto 相位 / 耳 / 内折 / 求解器
 *
 * 本文件负责：时间轴推进、铰链旋转、Snap/Auto 底部执行、厚度与缝焊。
 * 对外 API 仍从此模块导出，调用方无需改 import 路径。
 */
import type { FoldingCartonFaceId, FoldingCartonStyle } from '../types';
import * as THREE from 'three';
import type { getFoldingCartonGeometry } from './foldingCartonDielineData';
import {
  FOLDING_CARTON_FACE_ENTRIES,
  type FoldingCartonFaceLocalBounds,
  type FoldingCartonOutlinePoint,
} from './foldingCartonDielineData';
import { getFoldingCartonGeometryForStyle } from './foldingCartonStyleGeometry';
import {
  getActiveFoldingCartonFoldMetadata,
  getFoldingCartonAutoLockGluePairs,
  getFoldingCartonFoldMetadata,
  getFoldMetadata,
  resolveFoldingCartonPreviewStyle,
} from './foldingCarton/foldMetadata';
import {
  AUTO_LOCK_BOTTOM_RENDER_CLEARANCE_MM,
  AUTO_LOCK_MAIN_EAR_INWARD_ANGLE_DEG,
  AUTO_LOCK_MAIN_EAR_UNDERBITE_EXTRA_DEG,
  AUTO_LOCK_MAIN_TONGUE_ANCHOR_VERTEX_INDEX,
  AUTO_LOCK_OPEN_PHASE,
  AUTO_LOCK_SIDE_MATE_TIP_INWARD_ANGLE_DEG,
} from './foldingCarton/motion/autoLockBottomMotion';
import {
  SNAP_LOCK_BOTTOM_MOTION,
  SNAP_LOCK_MAIN_TONGUE_CURVE_SEGMENTS,
  SNAP_LOCK_RECEIVER_INSET_CLEARANCE_MM,
  SNAP_LOCK_TONGUE_FLEX,
  type SnapLockTongueFaceId,
} from './foldingCarton/motion/snapLockBottomMotion';
import type {
  FoldingCartonAutoLockGluePair,
  FoldingCartonFoldAxis,
  FoldingCartonFoldEdge,
  FoldingCartonFoldGroup,
  FoldingCartonFoldMetadata,
  FoldingCartonPreviewEdgeFace,
  FoldingCartonPreviewFace,
  FoldingCartonPreviewFoldState,
  FoldingCartonPreviewMode,
  FoldingCartonPreviewModel,
  FoldingCartonPreviewSurfaceId,
  FoldingCartonPreviewTriangleIndices,
  FoldingCartonPreviewVertex,
} from './foldingCarton/previewTypes';

// 公开类型与 fold 查询 — 保持原 import 路径兼容。
export type {
  FoldingCartonAutoLockGluePair,
  FoldingCartonFoldAxis,
  FoldingCartonFoldEdge,
  FoldingCartonFoldGroup,
  FoldingCartonFoldMetadata,
  FoldingCartonPreviewEdgeFace,
  FoldingCartonPreviewFace,
  FoldingCartonPreviewFoldState,
  FoldingCartonPreviewMode,
  FoldingCartonPreviewModel,
  FoldingCartonPreviewSurfaceId,
  FoldingCartonPreviewTriangleIndices,
  FoldingCartonPreviewVertex,
};

export { getFoldingCartonAutoLockGluePairs, getFoldingCartonFoldMetadata };

type FoldingCartonPreviewPieceConfig = {
  fold: FoldingCartonFoldMetadata;
  foldState: FoldingCartonPreviewFoldState;
  visible: boolean;
  normal: readonly [number, number, number];
  position: (
    point: { x: number; y: number },
    bounds: FoldingCartonFaceLocalBounds,
  ) => readonly [number, number, number];
};

// ---------------------------------------------------------------------------
// 常量：板厚、开盖角、隐藏面
// ---------------------------------------------------------------------------
const FOLDING_CARTON_FACE_IDS = new Set<FoldingCartonFaceId>(
  FOLDING_CARTON_FACE_ENTRIES.map((entry) => entry.id),
);

/** 默认灰板厚度（mm）；未配置 boardThicknessMm 时使用。 */
export const DEFAULT_FOLDING_CARTON_BOARD_THICKNESS_MM = 0.45;
/** open 位姿顶盖相对合盖再张开的角度。 */
const FOLDING_CARTON_OPEN_FLAP_ANGLE_RAD = Math.PI / 4;
/** 插舌在 open 时略回弹，避免与口盖共面闪烁。 */
const FOLDING_CARTON_OPEN_TUCK_RETURN_ANGLE_RAD = (5 * Math.PI) / 180;
/** open/closed 位姿均隐藏：粘合襟 HL、被主插舌挡住的 FB1。 */
const HIDDEN_FOLDING_CARTON_FACE_IDS = new Set<FoldingCartonFaceId>(['HL', 'FB1']);

// ---------------------------------------------------------------------------
// 选面 / 表面映射（fold 树见 foldingCarton/foldMetadata.ts）
// ---------------------------------------------------------------------------
const surfaceFaceMap = {
  front: { sourceFaceId: 'F', linkedFaceIds: ['F'] },
  back: { sourceFaceId: 'H', linkedFaceIds: ['H'] },
  left: { sourceFaceId: 'FR', linkedFaceIds: ['FR', 'FRT'] },
  right: { sourceFaceId: 'FL', linkedFaceIds: ['FL', 'FLT', 'HL'] },
  top: { sourceFaceId: 'HT2', linkedFaceIds: ['HT1', 'HT2'] },
  bottom: {
    sourceFaceId: 'FB2',
    linkedFaceIds: ['FB1', 'FB2', 'HB', 'HBR', 'FRB', 'FB', 'FBR', 'FLB'],
  },
} as const satisfies Record<
  FoldingCartonPreviewSurfaceId,
  { sourceFaceId: FoldingCartonFaceId; linkedFaceIds: readonly FoldingCartonFaceId[] }
>;

export function isFoldingCartonFaceId(value: unknown): value is FoldingCartonFaceId {
  return typeof value === 'string' && FOLDING_CARTON_FACE_IDS.has(value as FoldingCartonFaceId);
}

export function resolveFoldingCartonPreviewSurface(
  faceId: FoldingCartonFaceId | null | undefined,
): FoldingCartonPreviewSurfaceId | null {
  if (!faceId) {
    return null;
  }
  const surfaceIds = Object.keys(surfaceFaceMap) as FoldingCartonPreviewSurfaceId[];
  const match = surfaceIds.find((surfaceId) => {
    const linkedFaceIds: readonly FoldingCartonFaceId[] = surfaceFaceMap[surfaceId].linkedFaceIds;
    return linkedFaceIds.includes(faceId);
  });
  return match ?? null;
}

export function isFoldingCartonPreviewFaceSelected(
  previewFace: FoldingCartonPreviewFace,
  selectedFaceId: FoldingCartonFaceId | null | undefined,
): boolean {
  if (!selectedFaceId) {
    return false;
  }
  if (previewFace.sourceFaceId === selectedFaceId) {
    return true;
  }
  return previewFace.linkedFaceIds.includes(selectedFaceId);
}

export function getFoldingCartonPreviewTriangleIndices(
  previewFace: FoldingCartonPreviewFace,
): FoldingCartonPreviewTriangleIndices {
  const curvedTongueTriangles = buildSnapLockCurvedTongueTriangleIndices(previewFace);
  const triangles =
    curvedTongueTriangles ??
    triangulateProjectedPolygon(
      simplifyProjectedPolygon(
        previewFace.vertices.map((vertex, index) => ({
          index,
          ...projectPreviewVertex(vertex.position, previewFace.normal),
        })),
        previewFace.vertices,
      ),
    );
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
  vertices: readonly FoldingCartonPreviewVertex[],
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
      const previousPosition = new THREE.Vector3(...vertices[previous.index]!.position);
      const currentPosition = new THREE.Vector3(...vertices[current.index]!.position);
      const nextPosition = new THREE.Vector3(...vertices[next.index]!.position);
      const previousToCurrent = currentPosition.sub(previousPosition);
      const previousToNext = nextPosition.sub(previousPosition);
      const scale = previousToCurrent.length() * previousToNext.length();
      const isCollinearInThreeDimensions =
        scale <= epsilon ||
        new THREE.Vector3().crossVectors(previousToCurrent, previousToNext).length() / scale <=
          epsilon;
      if (
        Math.abs(projectedCross(previous, current, next)) <= epsilon &&
        isCollinearInThreeDimensions
      ) {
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
    const fallback = points;
    for (let index = 1; index < fallback.length - 1; index += 1) {
      triangles.push(fallback[0]!.index, fallback[index]!.index, fallback[index + 1]!.index);
    }
  }

  return triangles;
}

function buildSnapLockCurvedTongueTriangleIndices(face: FoldingCartonPreviewFace): number[] | null {
  if (face.sourceFaceId !== 'FB') {
    return null;
  }

  const uvTolerance = 1e-6;
  const rows: Array<{
    uvV: number;
    vertices: Array<{ index: number; uv: readonly [number, number] }>;
  }> = [];
  face.vertices.forEach((vertex, index) => {
    let row = rows.find((candidate) => Math.abs(candidate.uvV - vertex.uv[1]) <= uvTolerance);
    if (!row) {
      row = { uvV: vertex.uv[1], vertices: [] };
      rows.push(row);
    }
    row.vertices.push({ index, uv: vertex.uv });
  });

  const pairedRows = rows
    .filter((row) => row.vertices.length >= 2)
    .map((row) => ({
      ...row,
      vertices: row.vertices.sort((a, b) => a.uv[0] - b.uv[0]),
    }))
    .sort((a, b) => b.uvV - a.uvV);
  const requiredRowCount = SNAP_LOCK_MAIN_TONGUE_CURVE_SEGMENTS * 2 + 1;
  if (pairedRows.length < requiredRowCount) {
    return null;
  }

  const triangles: number[] = [];
  for (let rowIndex = 0; rowIndex < pairedRows.length - 1; rowIndex += 1) {
    const row = pairedRows[rowIndex]!.vertices;
    const nextRow = pairedRows[rowIndex + 1]!.vertices;
    const left = row[0]!.index;
    const right = row[row.length - 1]!.index;
    const nextLeft = nextRow[0]!.index;
    const nextRight = nextRow[nextRow.length - 1]!.index;
    triangles.push(left, right, nextRight, left, nextRight, nextLeft);
  }

  return triangles;
}

function triangleNormalDot(
  previewFace: FoldingCartonPreviewFace,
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

function rectPoints(bounds: FoldingCartonFaceLocalBounds): Array<{ x: number; y: number }> {
  return [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];
}

function resolveFoldingCartonPreviewOutline(
  foldingCartonStyle: FoldingCartonStyle,
  faceId: FoldingCartonFaceId,
  outline: readonly FoldingCartonOutlinePoint[],
): readonly FoldingCartonOutlinePoint[] {
  if (foldingCartonStyle !== 'snap_lock' || faceId !== 'FB' || outline.length < 4) {
    return outline;
  }

  const epsilon = 1e-6;
  const hingeY = Math.min(...outline.map((point) => point.y));
  const tongueYValues = outline.map((point) => point.y).filter((value) => value > hingeY + epsilon);
  if (tongueYValues.length === 0) {
    return outline;
  }

  const shoulderY = Math.min(...tongueYValues);
  return outline.flatMap((point, index) => {
    const nextPoint = outline[(index + 1) % outline.length]!;
    const startsAtHinge = Math.abs(point.y - hingeY) <= epsilon;
    const endsAtHinge = Math.abs(nextPoint.y - hingeY) <= epsilon;
    const startsAtShoulder = Math.abs(point.y - shoulderY) <= epsilon;
    const endsAtShoulder = Math.abs(nextPoint.y - shoulderY) <= epsilon;
    const isMainBodySide = (startsAtHinge && endsAtShoulder) || (endsAtHinge && startsAtShoulder);
    const isTongueSide =
      (startsAtShoulder && nextPoint.y > shoulderY + epsilon) ||
      (endsAtShoulder && point.y > shoulderY + epsilon);
    if (!isMainBodySide && !isTongueSide) {
      return [point];
    }

    const segmentPoints: FoldingCartonOutlinePoint[] = [point];
    for (let step = 1; step < SNAP_LOCK_MAIN_TONGUE_CURVE_SEGMENTS; step += 1) {
      const t = step / SNAP_LOCK_MAIN_TONGUE_CURVE_SEGMENTS;
      segmentPoints.push({
        x: THREE.MathUtils.lerp(point.x, nextPoint.x, t),
        y: THREE.MathUtils.lerp(point.y, nextPoint.y, t),
      });
    }
    return segmentPoints;
  });
}

function boundsWidth(bounds: FoldingCartonFaceLocalBounds): number {
  return bounds.maxX - bounds.minX;
}

function boundsHeight(bounds: FoldingCartonFaceLocalBounds): number {
  return bounds.maxY - bounds.minY;
}

function findBounds(
  geometry: ReturnType<typeof getFoldingCartonGeometry>,
  faceId: FoldingCartonFaceId,
): FoldingCartonFaceLocalBounds {
  const piece = geometry.pieces.find((entry) => entry.id === faceId);
  if (!piece) {
    throw new Error(`Missing Folding Carton face geometry for ${faceId}.`);
  }
  return piece.bounds;
}

function makeUv(
  point: { x: number; y: number },
  geometryBounds: FoldingCartonFaceLocalBounds,
  textureSizeMm: { width: number; height: number },
): readonly [number, number] {
  return [
    (point.x - geometryBounds.minX) / textureSizeMm.width,
    1 - (point.y - geometryBounds.minY) / textureSizeMm.height,
  ];
}

export function resolveFoldingCartonBoardThicknessMm(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return DEFAULT_FOLDING_CARTON_BOARD_THICKNESS_MM;
  }
  return Math.max(0, value);
}

export function resolveFoldingCartonTimelineProgress(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS;
  }
  return Math.min(1, Math.max(0, value));
}

export function resolveFoldingCartonTimelinePreviewMode(
  progress: number | null | undefined,
): FoldingCartonPreviewMode {
  const resolved = resolveFoldingCartonTimelineProgress(progress);
  if (resolved <= 0) {
    return 'flat';
  }
  if (resolved >= 1) {
    return 'closed';
  }
  return 'open';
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
  vertices: readonly FoldingCartonPreviewVertex[],
  normal: readonly [number, number, number],
  thicknessMm: number,
): readonly FoldingCartonPreviewVertex[] {
  return vertices.map((vertex) => ({
    position: offsetPositionByThickness(vertex.position, normal, thicknessMm),
    uv: vertex.uv,
  }));
}

function isTopTuckSharedCreaseEdge(
  faceId: FoldingCartonFaceId,
  start: FoldingCartonOutlinePoint,
  end: FoldingCartonOutlinePoint,
  mode: FoldingCartonPreviewMode,
): boolean {
  const epsilon = 0.001;
  if (mode === 'closed' && faceId === 'HT2') {
    return false;
  }
  if (faceId === 'HT1') {
    return start.y >= 10.75 - epsilon && end.y >= 10.75 - epsilon;
  }
  if (faceId === 'HT2') {
    return start.y <= 11.5 + epsilon && end.y <= 11.5 + epsilon;
  }
  return false;
}

function isPointOnSegment(
  point: FoldingCartonOutlinePoint,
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
  start: FoldingCartonOutlinePoint,
  end: FoldingCartonOutlinePoint,
  creaseLines: ReadonlyArray<readonly [number, number, number, number]>,
): boolean {
  return creaseLines.some(
    (creaseLine) => isPointOnSegment(start, creaseLine) && isPointOnSegment(end, creaseLine),
  );
}

function isOpenDustFlapBodyHingeEdge(
  faceId: FoldingCartonFaceId,
  start: FoldingCartonOutlinePoint,
  end: FoldingCartonOutlinePoint,
  bounds: FoldingCartonFaceLocalBounds,
  mode: FoldingCartonPreviewMode,
): boolean {
  if (mode !== 'open') {
    return false;
  }
  const epsilon = 0.001;
  if (faceId === 'FRT' || faceId === 'FLT') {
    return Math.abs(start.y - bounds.maxY) <= epsilon && Math.abs(end.y - bounds.maxY) <= epsilon;
  }
  if (faceId === 'FR' || faceId === 'FL') {
    return start.y <= bounds.minY + 0.5 + epsilon && end.y <= bounds.minY + 0.5 + epsilon;
  }
  return false;
}

function isOpenTopInnerBodyHingeEdge(
  faceId: FoldingCartonFaceId,
  start: FoldingCartonOutlinePoint,
  end: FoldingCartonOutlinePoint,
  bounds: FoldingCartonFaceLocalBounds,
  mode: FoldingCartonPreviewMode,
): boolean {
  if (mode !== 'open') {
    return false;
  }
  const epsilon = 0.001;
  if (faceId === 'H') {
    return Math.abs(start.y - bounds.minY) <= epsilon && Math.abs(end.y - bounds.minY) <= epsilon;
  }
  if (faceId === 'HT2') {
    return Math.abs(start.y - bounds.maxY) <= epsilon && Math.abs(end.y - bounds.maxY) <= epsilon;
  }
  return false;
}

type FoldingCartonEdgeFaceContext = {
  boxLength: number;
  boxWidth: number;
  faceTopY: number;
};

function isClosedHt2BodyPanelSeamEdge(
  faceId: FoldingCartonFaceId,
  outerStart: FoldingCartonPreviewVertex,
  outerEnd: FoldingCartonPreviewVertex,
  mode: FoldingCartonPreviewMode,
  context: FoldingCartonEdgeFaceContext,
): boolean {
  if (mode !== 'closed' || faceId !== 'HT2') {
    return false;
  }
  const epsilon = 0.06;
  const halfLength = context.boxLength / 2;
  const halfWidth = context.boxWidth / 2;
  const points = [outerStart.position, outerEnd.position];
  const onVerticalSideSeam = points.every(
    (point) => Math.abs(Math.abs(point[0]) - halfLength) <= epsilon,
  );
  const onBackSeam = points.every((point) => Math.abs(point[2] + halfWidth) <= epsilon);
  return onVerticalSideSeam || onBackSeam;
}

function isFoldedGlueSeamEdge(
  faceId: FoldingCartonFaceId,
  start: FoldingCartonOutlinePoint,
  end: FoldingCartonOutlinePoint,
  bounds: FoldingCartonFaceLocalBounds,
  mode: FoldingCartonPreviewMode,
): boolean {
  if (mode === 'flat' || faceId !== 'FL') {
    return false;
  }
  const epsilon = 0.001;
  return Math.abs(start.x - bounds.maxX) <= epsilon && Math.abs(end.x - bounds.maxX) <= epsilon;
}

function buildEdgeFaces(
  faceId: FoldingCartonFaceId,
  vertices: readonly FoldingCartonPreviewVertex[],
  innerVertices: readonly FoldingCartonPreviewVertex[],
  outline: readonly FoldingCartonOutlinePoint[],
  creaseLines: ReadonlyArray<readonly [number, number, number, number]>,
  bounds: FoldingCartonFaceLocalBounds,
  mode: FoldingCartonPreviewMode,
  edgeContext: FoldingCartonEdgeFaceContext,
): readonly FoldingCartonPreviewEdgeFace[] {
  if (vertices.length < 2 || innerVertices.length !== vertices.length) {
    return [];
  }

  return vertices.flatMap((outerStart, index) => {
    const nextIndex = (index + 1) % vertices.length;
    const outlineStart = outline[index]!;
    const outlineEnd = outline[nextIndex]!;
    const outerEnd = vertices[nextIndex]!;
    const keepClosedHt2BodySeamEdge = isClosedHt2BodyPanelSeamEdge(
      faceId,
      outerStart,
      outerEnd,
      mode,
      edgeContext,
    );
    if (
      (isCreaseEdge(outlineStart, outlineEnd, creaseLines) &&
        !isOpenDustFlapBodyHingeEdge(faceId, outlineStart, outlineEnd, bounds, mode) &&
        !isOpenTopInnerBodyHingeEdge(faceId, outlineStart, outlineEnd, bounds, mode) &&
        !keepClosedHt2BodySeamEdge) ||
      isFoldedGlueSeamEdge(faceId, outlineStart, outlineEnd, bounds, mode) ||
      isTopTuckSharedCreaseEdge(faceId, outlineStart, outlineEnd, mode)
    ) {
      return [];
    }
    return {
      sourceEdgeIndex: index,
      vertices: [
        outerStart,
        vertices[nextIndex]!,
        innerVertices[nextIndex]!,
        innerVertices[index]!,
      ],
    };
  });
}

function createFoldState(progress: number): FoldingCartonPreviewFoldState {
  return { progress };
}

function resolveFoldProgress(
  fold: FoldingCartonFoldMetadata,
  mode: FoldingCartonPreviewMode,
): number {
  if (mode === 'flat') {
    return 0;
  }
  if (mode === 'closed') {
    return 1;
  }
  if (fold.foldGroup === 'top-inner') {
    return 0.42;
  }
  if (fold.foldGroup === 'top-main-tuck') {
    return 0.5;
  }
  if (fold.foldGroup === 'top-dust') {
    return 0.5;
  }
  return 1;
}

function resolveFaceVisibility(
  faceId: FoldingCartonFaceId,
  mode: FoldingCartonPreviewMode,
): boolean {
  if (mode === 'flat') {
    return true;
  }
  return !HIDDEN_FOLDING_CARTON_FACE_IDS.has(faceId);
}

type FoldingCartonFoldEngineContext = {
  boxLength: number;
  boxWidth: number;
  boxHeight: number;
  bodyCenterY: number;
  frontBounds: FoldingCartonFaceLocalBounds;
  backBounds: FoldingCartonFaceLocalBounds;
  leftBounds: FoldingCartonFaceLocalBounds;
  rightBounds: FoldingCartonFaceLocalBounds;
  topBounds: FoldingCartonFaceLocalBounds;
  bottomBounds: FoldingCartonFaceLocalBounds;
  topMainTuckBounds: FoldingCartonFaceLocalBounds;
  bottomMainTuckBounds: FoldingCartonFaceLocalBounds;
  boardThicknessMm: number;
};

type StaticFoldingCartonFaceId = Exclude<
  FoldingCartonFaceId,
  `outside-${number}` | `inside-${number}` | 'HBR' | 'FBR'
>;

function createClosedFoldPieceConfig(
  faceId: StaticFoldingCartonFaceId,
  context: FoldingCartonFoldEngineContext,
): FoldingCartonPreviewPieceConfig {
  const {
    boxLength,
    boxWidth,
    boxHeight,
    bodyCenterY,
    frontBounds,
    backBounds,
    leftBounds,
    rightBounds,
    topBounds,
    bottomBounds,
    topMainTuckBounds,
    bottomMainTuckBounds,
    boardThicknessMm,
  } = context;
  const bodyXFromFront = (point: { x: number }) =>
    point.x - (frontBounds.minX + frontBounds.maxX) / 2;
  const bodyXFromBack = (point: { x: number }) => backBounds.maxX - point.x - boxLength / 2;
  const sideZFromLeft = (point: { x: number }) =>
    -boxWidth / 2 + ((point.x - leftBounds.minX) / boundsWidth(leftBounds)) * boxWidth;
  const sideZFromRight = (point: { x: number }) =>
    boxWidth / 2 - ((point.x - rightBounds.minX) / boundsWidth(rightBounds)) * boxWidth;
  const topZFromBackFlap = (point: { y: number }, bounds: FoldingCartonFaceLocalBounds) =>
    -boxWidth / 2 + ((bounds.maxY - point.y) / boundsHeight(bounds)) * boxWidth;
  const bottomZFromFrontFlap = (point: { y: number }, bounds: FoldingCartonFaceLocalBounds) =>
    boxWidth / 2 - ((point.y - bounds.minY) / boundsHeight(bounds)) * boxWidth;
  const closedTopCoverY = bodyCenterY - topBounds.maxY + boardThicknessMm;
  const sidePanelTopOutlineY = Math.min(leftBounds.minY, rightBounds.minY);
  const sidePanelYFromOutline = (point: { y: number }, bounds: FoldingCartonFaceLocalBounds) => {
    const topEdgeEpsilon = 0.001;
    const effectiveOutlineY =
      point.y <= bounds.minY + topEdgeEpsilon ? Math.min(point.y, sidePanelTopOutlineY) : point.y;
    return bodyCenterY - effectiveOutlineY;
  };
  const topTuckHingeY = topMainTuckBounds.maxY;
  const topTuckCenterX = (topMainTuckBounds.minX + topMainTuckBounds.maxX) / 2;
  const topTuckHingeZ = topZFromBackFlap({ y: topTuckHingeY }, topBounds);
  const closedTopTuckHingeY = closedTopCoverY - boardThicknessMm;
  const closedTopTuckOuterZ = topTuckHingeZ - boardThicknessMm;
  const topTuckX = (point: { x: number }) => topTuckCenterX - point.x;
  const fold = getFoldMetadata(faceId);
  const foldState = createFoldState(resolveFoldProgress(fold, 'closed'));
  const visible = resolveFaceVisibility(faceId, 'closed');

  switch (faceId) {
    case 'HL':
      return {
        fold,
        foldState,
        visible,
        normal: [-1, 0, 0],
        position: (point, bounds) => [
          boxLength / 2 - 0.35,
          bodyCenterY - point.y,
          -boxWidth / 2 + ((bounds.maxX - point.x) / boundsWidth(bounds)) * boundsWidth(bounds),
        ],
      };
    case 'H':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, -1],
        position: (point) => [bodyXFromBack(point), bodyCenterY - point.y, -boxWidth / 2],
      };
    case 'FR':
      return {
        fold,
        foldState,
        visible,
        normal: [-1, 0, 0],
        position: (point, bounds) => [
          -boxLength / 2,
          sidePanelYFromOutline(point, bounds),
          sideZFromLeft(point),
        ],
      };
    case 'F':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, 1],
        position: (point) => [bodyXFromFront(point), bodyCenterY - point.y, boxWidth / 2],
      };
    case 'FL':
      return {
        fold,
        foldState,
        visible,
        normal: [1, 0, 0],
        position: (point, bounds) => [
          boxLength / 2,
          sidePanelYFromOutline(point, bounds),
          sideZFromRight(point),
        ],
      };
    case 'FRT':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 1, 0],
        position: (point, bounds) => [
          -boxLength / 2 + ((bounds.maxY - point.y) / boundsHeight(bounds)) * boundsHeight(bounds),
          boxHeight / 2 - 0.35,
          sideZFromLeft(point),
        ],
      };
    case 'FLT':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 1, 0],
        position: (point, bounds) => [
          boxLength / 2 - ((bounds.maxY - point.y) / boundsHeight(bounds)) * boundsHeight(bounds),
          boxHeight / 2 - 0.35,
          sideZFromRight(point),
        ],
      };
    case 'HT2':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 1, 0],
        position: (point) => [
          bodyXFromBack(point),
          closedTopCoverY,
          topZFromBackFlap(point, topBounds),
        ],
      };
    case 'HT1':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, -1],
        position: (point) => [
          topTuckX(point),
          closedTopTuckHingeY - Math.max(0, topTuckHingeY - point.y),
          closedTopTuckOuterZ,
        ],
      };
    case 'FRB':
      return {
        fold,
        foldState,
        visible,
        normal: [0, -1, 0],
        position: (point, bounds) => [
          -boxLength / 2 + ((point.y - bounds.minY) / boundsHeight(bounds)) * boundsHeight(bounds),
          bodyCenterY - bounds.minY,
          sideZFromLeft(point),
        ],
      };
    case 'FLB':
      return {
        fold,
        foldState,
        visible,
        normal: [0, -1, 0],
        position: (point, bounds) => [
          boxLength / 2 - ((point.y - bounds.minY) / boundsHeight(bounds)) * boundsHeight(bounds),
          bodyCenterY - bounds.minY,
          sideZFromRight(point),
        ],
      };
    case 'FB2':
      return {
        fold,
        foldState,
        visible,
        normal: [0, -1, 0],
        position: (point) => [
          bodyXFromFront(point),
          -boxHeight / 2,
          bottomZFromFrontFlap(point, bottomBounds),
        ],
      };
    case 'FB1':
      return {
        fold,
        foldState,
        visible,
        normal: [0, 0, 1],
        position: (point) => [
          point.x - (bottomMainTuckBounds.minX + bottomMainTuckBounds.maxX) / 2,
          -boxHeight / 2 + (point.y - bottomMainTuckBounds.minY),
          -boxWidth / 2 + 0.35,
        ],
      };
    case 'HB':
      return {
        fold,
        foldState,
        visible,
        normal: [0, -1, 0],
        position: (point, bounds) => [
          bodyXFromBack(point),
          bodyCenterY - bounds.minY,
          -boxWidth / 2 + (point.y - bounds.minY),
        ],
      };
    case 'FB':
      return {
        fold,
        foldState,
        visible,
        normal: [0, -1, 0],
        position: (point, bounds) => [
          bodyXFromFront(point),
          bodyCenterY - bounds.minY,
          boxWidth / 2 - (point.y - bounds.minY),
        ],
      };
  }
}

function createOpenFoldPieceConfig(
  faceId: StaticFoldingCartonFaceId,
  context: FoldingCartonFoldEngineContext,
): FoldingCartonPreviewPieceConfig {
  const closedConfig = createClosedFoldPieceConfig(faceId, context);
  const fold = closedConfig.fold;
  const foldState = createFoldState(resolveFoldProgress(fold, 'open'));
  const visible = resolveFaceVisibility(faceId, 'open');

  if (faceId !== 'HT2' && faceId !== 'HT1' && faceId !== 'FRT' && faceId !== 'FLT') {
    return {
      ...closedConfig,
      foldState,
      visible,
    };
  }

  const {
    boxLength,
    boxWidth,
    boxHeight,
    backBounds,
    leftBounds,
    rightBounds,
    topBounds,
    topMainTuckBounds,
  } = context;
  const hingePivot = [0, boxHeight / 2, -boxWidth / 2] as const;
  const bodyXFromBack = (point: { x: number }) => backBounds.maxX - point.x - boxLength / 2;
  const sideZFromLeft = (point: { x: number }) =>
    -boxWidth / 2 + ((point.x - leftBounds.minX) / boundsWidth(leftBounds)) * boxWidth;
  const sideZFromRight = (point: { x: number }) =>
    boxWidth / 2 - ((point.x - rightBounds.minX) / boundsWidth(rightBounds)) * boxWidth;
  const topZFromBackFlap = (point: { y: number }, bounds: FoldingCartonFaceLocalBounds) =>
    -boxWidth / 2 + ((bounds.maxY - point.y) / boundsHeight(bounds)) * boxWidth;
  const topTuckHingeY = topMainTuckBounds.maxY;
  const topTuckHingeDepth = topZFromBackFlap({ y: topTuckHingeY }, topBounds) + boxWidth / 2;
  const topTuckCenterX = (topMainTuckBounds.minX + topMainTuckBounds.maxX) / 2;
  const topTuckX = (point: { x: number }) => topTuckCenterX - point.x;
  const dustLift = Math.sin(FOLDING_CARTON_OPEN_FLAP_ANGLE_RAD);
  const dustOut = Math.cos(FOLDING_CARTON_OPEN_FLAP_ANGLE_RAD);
  const leftDustDirection = [-dustOut, dustLift, 0] as const;
  const rightDustDirection = [dustOut, dustLift, 0] as const;
  const leftDustNormal = [-dustLift, -dustOut, 0] as const;
  const rightDustNormal = [dustLift, -dustOut, 0] as const;
  const topLidAngle = FOLDING_CARTON_OPEN_FLAP_ANGLE_RAD;
  const topTuckAngle = topLidAngle - FOLDING_CARTON_OPEN_TUCK_RETURN_ANGLE_RAD;
  const topLidDirection = [0, Math.sin(topLidAngle), -Math.cos(topLidAngle)] as const;
  const topLidNormal = [0, -Math.cos(topLidAngle), -Math.sin(topLidAngle)] as const;
  const topTuckDirection = [0, Math.sin(topTuckAngle), -Math.cos(topTuckAngle)] as const;
  const topTuckNormal = [0, -Math.cos(topTuckAngle), -Math.sin(topTuckAngle)] as const;

  switch (faceId) {
    case 'FRT':
      return {
        fold,
        foldState,
        visible,
        normal: leftDustNormal,
        position: (point, bounds) => {
          const flapDepth = ((bounds.maxY - point.y) / boundsHeight(bounds)) * boundsHeight(bounds);
          return [
            -boxLength / 2 + leftDustDirection[0] * flapDepth,
            boxHeight / 2 + leftDustDirection[1] * flapDepth,
            sideZFromLeft(point),
          ];
        },
      };
    case 'FLT':
      return {
        fold,
        foldState,
        visible,
        normal: rightDustNormal,
        position: (point, bounds) => {
          const flapDepth = ((bounds.maxY - point.y) / boundsHeight(bounds)) * boundsHeight(bounds);
          return [
            boxLength / 2 + rightDustDirection[0] * flapDepth,
            boxHeight / 2 + rightDustDirection[1] * flapDepth,
            sideZFromRight(point),
          ];
        },
      };
    case 'HT2':
      return {
        fold,
        foldState,
        visible,
        normal: topLidNormal,
        position: (point) => {
          const topDepth = topZFromBackFlap(point, topBounds) + boxWidth / 2;
          return [
            bodyXFromBack(point),
            hingePivot[1] + topLidDirection[1] * topDepth,
            hingePivot[2] + topLidDirection[2] * topDepth,
          ];
        },
      };
    case 'HT1':
      return {
        fold,
        foldState,
        visible,
        normal: topTuckNormal,
        position: (point) => {
          const flapDepth = Math.max(0, topTuckHingeY - point.y);
          const hinge = [
            topTuckX(point),
            hingePivot[1] + topLidDirection[1] * topTuckHingeDepth,
            hingePivot[2] + topLidDirection[2] * topTuckHingeDepth,
          ] as const;
          return [
            hinge[0] + topTuckDirection[0] * flapDepth,
            hinge[1] + topTuckDirection[1] * flapDepth,
            hinge[2] + topTuckDirection[2] * flapDepth,
          ];
        },
      };
  }
}

function createFlatFoldPieceConfig(
  fold: FoldingCartonFoldMetadata,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
): FoldingCartonPreviewPieceConfig {
  return {
    fold,
    foldState: createFoldState(resolveFoldProgress(fold, 'flat')),
    visible: resolveFaceVisibility(fold.faceId, 'flat'),
    normal: [0, 0, 1],
    position: toFlatPosition,
  };
}

const AUTO_LOCK_FLAT_BODY_ATTACHMENT_FACE_IDS = new Set<FoldingCartonFaceId>([
  'HB',
  'FRB',
  'FB',
  'FLB',
]);

// The approved Auto Lock template keeps a small cut clearance below these hinges.
// Weld only the flat 3D preview so that clearance does not render as background.
function createAutoLockFlatFoldPieceConfig(
  fold: FoldingCartonFoldMetadata,
  geometry: ReturnType<typeof getFoldingCartonGeometryForStyle>,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
): FoldingCartonPreviewPieceConfig {
  const baseConfig = createFlatFoldPieceConfig(fold, toFlatPosition);
  if (!AUTO_LOCK_FLAT_BODY_ATTACHMENT_FACE_IDS.has(fold.faceId) || !fold.parentFaceId) {
    return baseConfig;
  }

  const piece = geometry.pieces.find((entry) => entry.id === fold.faceId);
  const parent = geometry.pieces.find((entry) => entry.id === fold.parentFaceId);
  if (!piece || !parent) {
    return baseConfig;
  }

  const sourceAttachmentY = piece.bounds.minY;
  const parentMidY = (parent.bounds.minY + parent.bounds.maxY) / 2;
  const creaseCandidates = geometry.creaseLines.filter(([x1, y1, x2, y2]) => {
    if (Math.abs(y1 - y2) > 1e-6 || y1 < parentMidY) {
      return false;
    }
    const overlap =
      Math.min(Math.max(x1, x2), piece.bounds.maxX) - Math.max(Math.min(x1, x2), piece.bounds.minX);
    return overlap > 1e-6;
  });
  const attachmentY = creaseCandidates.length
    ? creaseCandidates
        .slice(1)
        .reduce(
          (closestY, [, y]) =>
            Math.abs(y - sourceAttachmentY) < Math.abs(closestY - sourceAttachmentY) ? y : closestY,
          creaseCandidates[0]![1],
        )
    : parent.bounds.maxY;

  return {
    ...baseConfig,
    position: (point) => {
      let weldedY = point.y;
      if (attachmentY > sourceAttachmentY) {
        weldedY = Math.max(weldedY, attachmentY);
      } else if (Math.abs(weldedY - sourceAttachmentY) <= 1e-6) {
        weldedY = attachmentY;
      }
      return toFlatPosition({ x: point.x, y: weldedY });
    },
  };
}

// ---------------------------------------------------------------------------
// 静态位姿入口：flat | open | closed
// auto_lock / snap_lock 的非 flat 会转到连续时间轴，与拉条动画一致。
// ---------------------------------------------------------------------------
export function buildFoldingCartonPreviewModel(
  length: number,
  width: number,
  height: number,
  mode: FoldingCartonPreviewMode = 'closed',
  boardThicknessMm?: number | null,
  foldingCartonStyle?: FoldingCartonStyle | null,
): FoldingCartonPreviewModel {
  const resolvedStyle = resolveFoldingCartonPreviewStyle(foldingCartonStyle);
  if ((resolvedStyle === 'auto_lock' || resolvedStyle === 'snap_lock') && mode !== 'flat') {
    return buildFoldingCartonContinuousTimelineModel(
      length,
      width,
      height,
      mode === 'open' ? FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS : 1,
      boardThicknessMm,
      resolvedStyle,
    );
  }
  const geometry = getFoldingCartonGeometryForStyle(resolvedStyle, length, width, height);
  const resolvedBoardThicknessMm = resolveFoldingCartonBoardThicknessMm(boardThicknessMm);
  const frontBounds = findBounds(geometry, 'F');
  const backBounds = findBounds(geometry, 'H');
  const leftBounds = findBounds(geometry, 'FR');
  const rightBounds = findBounds(geometry, 'FL');
  const topBounds = findBounds(geometry, 'HT2');
  const bottomBounds = findBounds(geometry, resolvedStyle === 'double_tuck' ? 'FB2' : 'FB');
  const topMainTuckBounds = findBounds(geometry, 'HT1');
  const bottomMainTuckBounds =
    resolvedStyle === 'double_tuck' ? findBounds(geometry, 'FB1') : bottomBounds;

  const boxLength = boundsWidth(frontBounds);
  const boxWidth = boundsWidth(leftBounds);
  const boxHeight = boundsHeight(frontBounds);
  const bodyCenterY = (frontBounds.minY + frontBounds.maxY) / 2;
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

  const foldEngineContext: FoldingCartonFoldEngineContext = {
    boxLength,
    boxWidth,
    boxHeight,
    bodyCenterY,
    frontBounds,
    backBounds,
    leftBounds,
    rightBounds,
    topBounds,
    bottomBounds,
    topMainTuckBounds,
    bottomMainTuckBounds,
    boardThicknessMm: resolvedBoardThicknessMm,
  };
  // Non-flat auto/snap-lock modes returned through the timeline above; these branches use static face IDs.
  const pieceConfigs = getActiveFoldingCartonFoldMetadata(resolvedStyle).map((fold) =>
    mode === 'flat'
      ? resolvedStyle === 'auto_lock'
        ? createAutoLockFlatFoldPieceConfig(fold, geometry, toFlatPosition)
        : createFlatFoldPieceConfig(fold, toFlatPosition)
      : mode === 'open'
        ? createOpenFoldPieceConfig(fold.faceId as StaticFoldingCartonFaceId, foldEngineContext)
        : createClosedFoldPieceConfig(fold.faceId as StaticFoldingCartonFaceId, foldEngineContext),
  );

  const faces = pieceConfigs.map((config) => {
    const piece = geometry.pieces.find((entry) => entry.id === config.fold.faceId);
    if (!piece) {
      throw new Error(`Missing Folding Carton preview piece for ${config.fold.faceId}.`);
    }
    const bounds = piece.bounds;
    const sourceOutline = piece.outline.length >= 3 ? piece.outline : rectPoints(bounds);
    const outline = resolveFoldingCartonPreviewOutline(
      resolvedStyle,
      config.fold.faceId,
      sourceOutline,
    );
    const vertices: FoldingCartonPreviewFace['vertices'] = outline.map((point) => ({
      position: config.position(point, bounds),
      uv: makeUv(point, geometry.bounds, textureSizeMm),
    }));
    const innerVertices = buildInnerVertices(vertices, config.normal, resolvedBoardThicknessMm);
    const edgeFaces = buildEdgeFaces(
      config.fold.faceId,
      vertices,
      innerVertices,
      outline,
      geometry.creaseLines,
      bounds,
      mode,
      {
        boxLength,
        boxWidth,
        faceTopY: Math.max(...vertices.map((vertex) => vertex.position[1])),
      },
    );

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

  return mode === 'flat'
    ? {
        faces,
        textureSizeMm,
        boxSizeMm: {
          length: boxLength,
          width: boxWidth,
          height: boxHeight,
        },
        boardThicknessMm: resolvedBoardThicknessMm,
        foldingCartonStyle: resolvedStyle,
      }
    : finalizeFoldingCartonPreviewModel({
        faces,
        textureSizeMm,
        boxSizeMm: {
          length: boxLength,
          width: boxWidth,
          height: boxHeight,
        },
        boardThicknessMm: resolvedBoardThicknessMm,
        foldingCartonStyle: resolvedStyle,
      });
}

function normalizeVector(
  vector: readonly [number, number, number],
  fallback: readonly [number, number, number],
): readonly [number, number, number] {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 1e-8) {
    return fallback;
  }
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

type FoldingCartonRigidFrame = {
  origin: THREE.Vector3;
  quaternion: THREE.Quaternion;
};

function vectorFromPosition(position: readonly [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(position[0], position[1], position[2]);
}

function positionFromVector(vector: THREE.Vector3): readonly [number, number, number] {
  return [vector.x, vector.y, vector.z];
}

function buildFallbackAxis(
  axis: THREE.Vector3,
  fallback: readonly [number, number, number],
): THREE.Vector3 {
  if (axis.lengthSq() > 1e-8) {
    return axis.normalize();
  }
  return new THREE.Vector3(...fallback).normalize();
}

// ---------------------------------------------------------------------------
// 几何工具：刚体帧、厚度内表面、缝焊、共享顶点
// ---------------------------------------------------------------------------
function buildFaceRigidFrame(face: FoldingCartonPreviewFace): FoldingCartonRigidFrame {
  const first = face.vertices[0];
  const second = face.vertices[1] ?? first;
  const third = face.vertices[2] ?? second;
  const origin = vectorFromPosition(first?.position ?? [0, 0, 0]);
  let xAxis = vectorFromPosition(second?.position ?? first?.position ?? [1, 0, 0]).sub(origin);
  const thirdAxis = vectorFromPosition(third?.position ?? first?.position ?? [0, 1, 0]).sub(origin);
  let zAxis = new THREE.Vector3(...face.normal);

  xAxis = buildFallbackAxis(xAxis, [1, 0, 0]);
  zAxis = buildFallbackAxis(zAxis, [0, 0, 1]);

  if (Math.abs(xAxis.dot(zAxis)) > 0.98) {
    xAxis = buildFallbackAxis(thirdAxis, [1, 0, 0]);
  }

  let yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
  yAxis = buildFallbackAxis(yAxis, [0, 1, 0]);
  xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();

  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return {
    origin,
    quaternion: new THREE.Quaternion().setFromRotationMatrix(basis),
  };
}

function transformFaceWithRigidFrameDelta(
  face: FoldingCartonPreviewFace,
  fromFrameFace: FoldingCartonPreviewFace,
  toFrameFace: FoldingCartonPreviewFace,
  boardThicknessMm: number,
): FoldingCartonPreviewFace {
  const fromFrame = buildFaceRigidFrame(fromFrameFace);
  const toFrame = buildFaceRigidFrame(toFrameFace);
  const inverseFromQuaternion = fromFrame.quaternion.clone().invert();
  const deltaQuaternion = toFrame.quaternion.clone().multiply(inverseFromQuaternion);
  const normal = positionFromVector(
    new THREE.Vector3(...face.normal).applyQuaternion(deltaQuaternion).normalize(),
  );
  const vertices = face.vertices.map((vertex) => {
    const offset = vectorFromPosition(vertex.position).sub(fromFrame.origin);
    const position = toFrame.origin.clone().add(offset.applyQuaternion(deltaQuaternion));
    return {
      ...vertex,
      position: positionFromVector(position),
    };
  });

  return rebuildFaceGeometry(face, vertices, normal, boardThicknessMm);
}

function rebuildFaceGeometry(
  face: FoldingCartonPreviewFace,
  vertices: readonly FoldingCartonPreviewVertex[],
  normal: readonly [number, number, number],
  boardThicknessMm: number,
  innerVerticesOverride?: readonly FoldingCartonPreviewVertex[],
): FoldingCartonPreviewFace {
  const resolvedNormal = normalizeVector(normal, face.normal);
  const innerVertices =
    innerVerticesOverride ?? buildInnerVertices(vertices, resolvedNormal, boardThicknessMm);
  const edgeFaces = face.edgeFaces.flatMap<FoldingCartonPreviewEdgeFace>((edgeFace) => {
    const startIndex = edgeFace.sourceEdgeIndex;
    const nextIndex = (startIndex + 1) % vertices.length;
    const outerStart = vertices[startIndex];
    const outerEnd = vertices[nextIndex]!;
    const innerEnd = innerVertices[nextIndex];
    const innerStart = innerVertices[startIndex];
    if (!outerStart || !outerEnd || !innerEnd || !innerStart) {
      return [];
    }
    return {
      sourceEdgeIndex: startIndex,
      vertices: [outerStart, outerEnd, innerEnd, innerStart],
    };
  });

  return {
    ...face,
    vertices,
    innerVertices,
    edgeFaces,
    normal: resolvedNormal,
  };
}

function previewPositionsMatch(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  tolerance = FOLDING_CARTON_SHARED_INNER_VERTEX_TOLERANCE_MM,
): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tolerance;
}

function addPreviewNormals(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): readonly [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function resolveSharedOuterVertexInnerPosition(
  outerPosition: readonly [number, number, number],
  normals: ReadonlyArray<readonly [number, number, number]>,
  boardThicknessMm: number,
): readonly [number, number, number] {
  const normalSum = normals.reduce((sum, normal) => addPreviewNormals(sum, normal), [
    0, 0, 0,
  ] as readonly [number, number, number]);
  let miterScaleMm = boardThicknessMm;
  if (normals.length === 2) {
    // The bisector projects to 1 + dot(n1, n2) along each wall normal.
    // Preserve one board thickness near flat and keep the offset bounded as the tube folds back.
    const alignment = vectorFromPosition(normals[0]!).dot(vectorFromPosition(normals[1]!));
    miterScaleMm /= 1 + Math.max(0, alignment);
  }
  return offsetPositionByThickness(outerPosition, normalSum, miterScaleMm);
}

/** 盒体折痕处按共享外顶点做法向叠加斜接，避免外贴图面在背面与侧板之间出现缝隙。 */
function applySharedOuterVertexInnerMiters(
  model: FoldingCartonPreviewModel,
  faceIds: ReadonlySet<FoldingCartonFaceId> = FOLDING_CARTON_BODY_FACE_IDS,
): FoldingCartonPreviewModel {
  type SharedInnerVertexRef = {
    faceId: FoldingCartonFaceId;
    vertexIndex: number;
  };

  type SharedInnerVertexCluster = {
    position: readonly [number, number, number];
    refs: SharedInnerVertexRef[];
    normalsByWall: Map<FoldingCartonFaceId, FoldingCartonPreviewFace['normal']>;
  };

  const targetFaces = model.faces.filter((face) => faceIds.has(face.sourceFaceId));
  const clusters: SharedInnerVertexCluster[] = [];

  for (const face of targetFaces) {
    face.vertices.forEach((vertex, vertexIndex) => {
      const existingCluster = clusters.find((cluster) =>
        previewPositionsMatch(cluster.position, vertex.position),
      );
      if (existingCluster) {
        existingCluster.refs.push({ faceId: face.sourceFaceId, vertexIndex });
        // Welding can bring several outline vertices from one wall to this point.
        existingCluster.normalsByWall.set(face.sourceFaceId, face.normal);
        return;
      }
      clusters.push({
        position: vertex.position,
        refs: [{ faceId: face.sourceFaceId, vertexIndex }],
        normalsByWall: new Map([[face.sourceFaceId, face.normal]]),
      });
    });
  }

  const innerPositionByRef = new Map<string, readonly [number, number, number]>();
  for (const cluster of clusters) {
    const innerPosition = resolveSharedOuterVertexInnerPosition(
      cluster.position,
      [...cluster.normalsByWall.values()],
      model.boardThicknessMm,
    );
    for (const ref of cluster.refs) {
      innerPositionByRef.set(`${ref.faceId}:${ref.vertexIndex}`, innerPosition);
    }
  }

  return {
    ...model,
    faces: model.faces.map((face) => {
      if (!faceIds.has(face.sourceFaceId)) {
        return face;
      }
      const innerVertices = face.innerVertices.map((innerVertex, vertexIndex) => {
        const miteredPosition = innerPositionByRef.get(`${face.sourceFaceId}:${vertexIndex}`);
        if (!miteredPosition) {
          return innerVertex;
        }
        return {
          ...innerVertex,
          position: miteredPosition,
        };
      });
      return rebuildFaceGeometry(
        face,
        face.vertices,
        face.normal,
        model.boardThicknessMm,
        innerVertices,
      );
    }),
  };
}

function finalizeFoldingCartonPreviewModel(
  model: FoldingCartonPreviewModel,
): FoldingCartonPreviewModel {
  return applySharedOuterVertexInnerMiters(model);
}

function weldFoldingCartonBodyPanelSeams(
  model: FoldingCartonPreviewModel,
): FoldingCartonPreviewModel {
  const seamPairs = [
    ['H', 'FR'],
    ['H', 'FL'],
  ] as const satisfies ReadonlyArray<readonly [FoldingCartonFaceId, FoldingCartonFaceId]>;
  const creaseToleranceMm = model.boardThicknessMm + 0.06;

  let nextModel = model;
  for (const [parentFaceId, childFaceId] of seamPairs) {
    const parentFace = getPreviewFace(nextModel, parentFaceId);
    const childFace = getPreviewFace(nextModel, childFaceId);
    const hinge = resolveBodyPanelSeamLine(parentFace, childFace);
    if (!hinge) {
      continue;
    }

    const axis = timelineNormalizeVec3([
      hinge.end[0] - hinge.start[0],
      hinge.end[1] - hinge.start[1],
      hinge.end[2] - hinge.start[2],
    ]);
    const weldedChildVertices = childFace.vertices.map((vertex) => {
      if (distancePointToSegment(vertex.position, hinge.start, hinge.end) > creaseToleranceMm) {
        return vertex;
      }

      const relative: TimelineVec3 = [
        vertex.position[0] - hinge.start[0],
        vertex.position[1] - hinge.start[1],
        vertex.position[2] - hinge.start[2],
      ];
      const alongAxis = relative[0] * axis[0] + relative[1] * axis[1] + relative[2] * axis[2];
      const targetOnHinge: TimelineVec3 = [
        hinge.start[0] + axis[0] * alongAxis,
        hinge.start[1] + axis[1] * alongAxis,
        hinge.start[2] + axis[2] * alongAxis,
      ];

      let bestParentPosition: TimelineVec3 | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const parentVertex of parentFace.vertices) {
        const distance = Math.hypot(
          parentVertex.position[0] - targetOnHinge[0],
          parentVertex.position[1] - targetOnHinge[1],
          parentVertex.position[2] - targetOnHinge[2],
        );
        if (distance < bestDistance) {
          bestDistance = distance;
          bestParentPosition = parentVertex.position;
        }
      }
      if (!bestParentPosition || bestDistance > creaseToleranceMm) {
        return vertex;
      }
      return {
        ...vertex,
        position: bestParentPosition,
      };
    });

    nextModel = replacePreviewFace(
      nextModel,
      rebuildFaceGeometry(
        childFace,
        weldedChildVertices,
        childFace.normal,
        nextModel.boardThicknessMm,
      ),
    );
  }

  return nextModel;
}

function applyFoldingCartonBodyPanelSeamWeldProgress(
  model: FoldingCartonPreviewModel,
  progress: number,
): FoldingCartonPreviewModel {
  if (progress <= 0) {
    return model;
  }
  const weldedModel = weldFoldingCartonBodyPanelSeams(model);
  if (progress >= 1) {
    return weldedModel;
  }

  return replacePreviewFaces(
    model,
    (['FR', 'FL'] as const).map((faceId) => {
      const sourceFace = getPreviewFace(model, faceId);
      const weldedFace = getPreviewFace(weldedModel, faceId);
      return rebuildFaceGeometry(
        sourceFace,
        sourceFace.vertices.map((vertex, index) => {
          const weldedVertex = weldedFace.vertices[index]!;
          return {
            ...vertex,
            position: [
              THREE.MathUtils.lerp(vertex.position[0], weldedVertex.position[0], progress),
              THREE.MathUtils.lerp(vertex.position[1], weldedVertex.position[1], progress),
              THREE.MathUtils.lerp(vertex.position[2], weldedVertex.position[2], progress),
            ],
          };
        }),
        sourceFace.normal,
        model.boardThicknessMm,
      );
    }),
  );
}

function resolveBodyPanelSeamLine(
  parentFace: FoldingCartonPreviewFace,
  childFace: FoldingCartonPreviewFace,
): { start: TimelineVec3; end: TimelineVec3 } | null {
  if (parentFace.vertices.length < 2 || childFace.vertices.length < 2) {
    return null;
  }

  const childAverageX =
    childFace.vertices.reduce((sum, vertex) => sum + vertex.position[0], 0) /
    childFace.vertices.length;
  const parentXValues = parentFace.vertices.map((vertex) => vertex.position[0]);
  const minParentX = Math.min(...parentXValues);
  const maxParentX = Math.max(...parentXValues);
  const seamX =
    Math.abs(childAverageX - minParentX) <= Math.abs(childAverageX - maxParentX)
      ? minParentX
      : maxParentX;
  const onSeam = parentFace.vertices.filter(
    (vertex) => Math.abs(vertex.position[0] - seamX) <= 0.05,
  );
  if (onSeam.length < 2) {
    return null;
  }

  const yValues = onSeam.map((vertex) => vertex.position[1]);
  const z =
    onSeam.reduce((sum, vertex) => sum + vertex.position[2], 0) / Math.max(1, onSeam.length);
  return {
    start: [seamX, Math.min(...yValues), z],
    end: [seamX, Math.max(...yValues), z],
  };
}

function replacePreviewFace(
  model: FoldingCartonPreviewModel,
  replacement: FoldingCartonPreviewFace,
): FoldingCartonPreviewModel {
  return {
    ...model,
    faces: model.faces.map((face) =>
      face.sourceFaceId === replacement.sourceFaceId ? replacement : face,
    ),
  };
}

function getPreviewFace(
  model: FoldingCartonPreviewModel,
  faceId: FoldingCartonFaceId,
): FoldingCartonPreviewFace {
  const face = model.faces.find((entry) => entry.sourceFaceId === faceId);
  if (!face) {
    throw new Error(`Missing Folding Carton timeline face ${faceId}.`);
  }
  return face;
}

function replacePreviewFaces(
  model: FoldingCartonPreviewModel,
  replacements: readonly FoldingCartonPreviewFace[],
): FoldingCartonPreviewModel {
  const replacementById = new Map(replacements.map((face) => [face.sourceFaceId, face]));
  return {
    ...model,
    faces: model.faces.map((face) => replacementById.get(face.sourceFaceId) ?? face),
  };
}

// ---------------------------------------------------------------------------
// 全局时间轴：open 5 step + close 3 step（拉条 0→1）
// Auto Lock 另有 phase 映射叠在同一 progress 上。
// ---------------------------------------------------------------------------
const FOLDING_CARTON_OPEN_PHASE_STEP_COUNT = 5;
const FOLDING_CARTON_CLOSE_PHASE_STEP_COUNT = 3;
const FOLDING_CARTON_TIMELINE_STEP_COUNT =
  FOLDING_CARTON_OPEN_PHASE_STEP_COUNT + FOLDING_CARTON_CLOSE_PHASE_STEP_COUNT;

/** open 关键帧：step 5 结束（第 10 档，10/16 = 5/8） */
export const FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS =
  (FOLDING_CARTON_OPEN_PHASE_STEP_COUNT * 2) / (FOLDING_CARTON_TIMELINE_STEP_COUNT * 2);

/** step 1 结束（第 2 档，2/16 = 1/8）；此后 3D 锚点固定在 H 面 */
export const FOLDING_CARTON_STEP1_END_TIMELINE_PROGRESS = 1 / FOLDING_CARTON_TIMELINE_STEP_COUNT;

/**
 * flat→open（step 1–5）：
 * 1 FR | 2 F | 3 FL | 4 FRB/FLB | 5 FB2, then FB1 insertion. Top stays upright.
 */
const FOLDING_CARTON_OPEN_FOLD_STEP: Partial<Record<FoldingCartonFaceId, number>> = {
  HL: 1,
  FR: 1,
  F: 2,
  FL: 3,
  FRB: 4,
  FLB: 4,
  FB1: 5,
  FB2: 5,
  HB: 5,
  FB: 5,
  FRT: 5,
  FLT: 5,
  HT2: 5,
};

/** open→closed（step 6–8）：6 dust inside 面内折 45° | 7 dust+HT1 inside 面内折 90° | 8 HT2 inside 面内折 90° */
const FOLDING_CARTON_CLOSE_FOLD_STEP: Partial<Record<FoldingCartonFaceId, number>> = {
  FRT: 7,
  FLT: 7,
  HT1: 7,
  HT2: 8,
};

const FOLDING_CARTON_TOP_FLAP_FACE_IDS = new Set<FoldingCartonFaceId>(['FRT', 'FLT', 'HT2', 'HT1']);
const FOLDING_CARTON_BOTTOM_FLAP_FACE_IDS = new Set<FoldingCartonFaceId>([
  'FB2',
  'FRB',
  'FLB',
  'HB',
  'HBR',
  'FB',
  'FBR',
]);
const FOLDING_CARTON_BODY_FACE_IDS = new Set<FoldingCartonFaceId>(['H', 'FR', 'F', 'FL']);
const FOLDING_CARTON_SHARED_INNER_VERTEX_TOLERANCE_MM = 0.02;

type TimelineVec3 = readonly [number, number, number];

type FoldingCartonTimelineFoldRotation = {
  step: number;
  angleRad: number;
  start: TimelineVec3;
  end: TimelineVec3;
  effectiveAngleRad?: number;
};

type AppliedFoldingCartonTimelineFoldRotation = FoldingCartonTimelineFoldRotation & {
  effectiveAngleRad: number;
};

type FoldingCartonBoundsByFaceId = Readonly<
  Partial<Record<FoldingCartonFaceId, FoldingCartonFaceLocalBounds>>
>;
type FoldingCartonOutlinesByFaceId = Readonly<
  Partial<Record<FoldingCartonFaceId, readonly FoldingCartonOutlinePoint[]>>
>;

type FoldingCartonKinematicAngleResolver = (
  fold: FoldingCartonFoldMetadata,
  stepProgress: number,
) => number;

function timelineNormalizeVec3(vector: TimelineVec3): TimelineVec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length <= 1e-8) {
    return [0, 0, 1];
  }
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function timelineRotateVec3AroundAxis(
  vector: TimelineVec3,
  axis: TimelineVec3,
  angleRad: number,
): TimelineVec3 {
  if (Math.abs(angleRad) <= 1e-8) {
    return vector;
  }
  const unitAxis = timelineNormalizeVec3(axis);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const cross: TimelineVec3 = [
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

function timelineRotatePointAroundLine(
  point: TimelineVec3,
  start: TimelineVec3,
  end: TimelineVec3,
  angleRad: number,
): TimelineVec3 {
  const axis = timelineNormalizeVec3([end[0] - start[0], end[1] - start[1], end[2] - start[2]]);
  const relative: TimelineVec3 = [point[0] - start[0], point[1] - start[1], point[2] - start[2]];
  const rotated = timelineRotateVec3AroundAxis(relative, axis, angleRad);
  return [start[0] + rotated[0], start[1] + rotated[1], start[2] + rotated[2]];
}

function resolveFoldingCartonTimelineStepProgress(globalProgress: number, step: number): number {
  if (globalProgress <= 0) {
    return 0;
  }
  if (globalProgress >= 1) {
    return 1;
  }
  const stepIndex = Math.max(1, Math.min(FOLDING_CARTON_TIMELINE_STEP_COUNT, step));
  const stepSpan = 1 / FOLDING_CARTON_TIMELINE_STEP_COUNT;
  const stepStart = (stepIndex - 1) * stepSpan;
  if (globalProgress <= stepStart) {
    return 0;
  }
  const stepEnd = stepIndex * stepSpan;
  if (globalProgress >= stepEnd) {
    return 1;
  }
  return (globalProgress - stepStart) / stepSpan;
}

function resolveUnitIntervalProgress(value: number, start: number, end: number): number {
  if (value <= start) {
    return 0;
  }
  if (value >= end) {
    return 1;
  }
  return (value - start) / (end - start);
}

function smoothUnitIntervalProgress(value: number, start: number, end: number): number {
  const progress = resolveUnitIntervalProgress(value, start, end);
  return progress * progress * (3 - 2 * progress);
}

function resolveFoldingCartonAutoLockPhaseProgress(globalTimelineProgress: number) {
  const progress = Math.min(
    1,
    Math.max(0, globalTimelineProgress / FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS),
  );
  return {
    preFold: smoothUnitIntervalProgress(progress, 0, AUTO_LOCK_OPEN_PHASE.preFoldEnd),
    flatTube: smoothUnitIntervalProgress(
      progress,
      AUTO_LOCK_OPEN_PHASE.preFoldEnd,
      AUTO_LOCK_OPEN_PHASE.flatTubeEnd,
    ),
    erection: smoothUnitIntervalProgress(
      progress,
      AUTO_LOCK_OPEN_PHASE.flatTubeEnd,
      AUTO_LOCK_OPEN_PHASE.erectionEnd,
    ),
    bottomLock: smoothUnitIntervalProgress(progress, AUTO_LOCK_OPEN_PHASE.lockStart, 1),
  };
}

function resolveFoldingCartonKinematicStepProgress(progress: number, step: number): number {
  return Math.min(1, Math.max(0, progress * FOLDING_CARTON_OPEN_PHASE_STEP_COUNT - (step - 1)));
}

function resolveFoldingCartonFaceFoldStepProgress(
  globalProgress: number,
  faceId: FoldingCartonFaceId,
): number {
  const openStep = FOLDING_CARTON_OPEN_FOLD_STEP[faceId];
  if (openStep !== undefined) {
    const stepProgress = resolveFoldingCartonTimelineStepProgress(globalProgress, openStep);
    if (faceId === 'HB') {
      return Math.min(1, stepProgress * 2);
    }
    if (faceId === 'FB') {
      return Math.min(1, Math.max(0, stepProgress * 2 - 1));
    }
    return stepProgress;
  }
  const closeStep = FOLDING_CARTON_CLOSE_FOLD_STEP[faceId];
  if (closeStep !== undefined) {
    return resolveFoldingCartonTimelineStepProgress(globalProgress, closeStep);
  }
  const fallbackStep =
    FOLDING_CARTON_OPEN_FOLD_STEP[faceId] ?? getFoldMetadata(faceId).stackingOrder;
  return resolveFoldingCartonTimelineStepProgress(globalProgress, fallbackStep);
}

function settleSnapLockBottomAngleDeg(peakAngleDeg: number, step5Progress: number): number {
  return THREE.MathUtils.lerp(
    peakAngleDeg,
    90,
    smoothUnitIntervalProgress(step5Progress, SNAP_LOCK_BOTTOM_MOTION.settleStart, 1),
  );
}

function resolveSnapLockBottomFaceAngleDeg(
  globalProgress: number,
  faceId: FoldingCartonFaceId,
): number {
  const step5Progress = resolveFoldingCartonTimelineStepProgress(globalProgress, 5);

  if (faceId === 'HB') {
    const step4Progress = resolveFoldingCartonTimelineStepProgress(globalProgress, 4);
    const peakAngleDeg =
      SNAP_LOCK_BOTTOM_MOTION.receiverPeakAngleDeg *
      smoothUnitIntervalProgress(step4Progress, 0, 1);
    return -settleSnapLockBottomAngleDeg(peakAngleDeg, step5Progress);
  }

  if (faceId === 'FRB' || faceId === 'FLB') {
    const peakAngleDeg =
      SNAP_LOCK_BOTTOM_MOTION.wingPeakAngleDeg *
      smoothUnitIntervalProgress(step5Progress, 0, SNAP_LOCK_BOTTOM_MOTION.wingInsertionEnd);
    return -settleSnapLockBottomAngleDeg(peakAngleDeg, step5Progress);
  }

  if (faceId === 'FB') {
    const peakAngleDeg =
      SNAP_LOCK_BOTTOM_MOTION.mainPeakAngleDeg *
      smoothUnitIntervalProgress(
        step5Progress,
        SNAP_LOCK_BOTTOM_MOTION.mainInsertionStart,
        SNAP_LOCK_BOTTOM_MOTION.mainInsertionEnd,
      );
    return -settleSnapLockBottomAngleDeg(peakAngleDeg, step5Progress);
  }

  return 0;
}

function resolveSnapLockTongueFlexAngleDeg(
  globalProgress: number,
  faceId: SnapLockTongueFaceId,
): number {
  const step5Progress = resolveFoldingCartonTimelineStepProgress(globalProgress, 5);
  const flex = SNAP_LOCK_TONGUE_FLEX[faceId];
  if (step5Progress <= flex.startProgress) {
    return 0;
  }
  if (step5Progress <= flex.peakProgress) {
    return (
      flex.peakAngleDeg *
      smoothUnitIntervalProgress(step5Progress, flex.startProgress, flex.peakProgress)
    );
  }

  return THREE.MathUtils.lerp(
    flex.peakAngleDeg,
    flex.settledAngleDeg,
    smoothUnitIntervalProgress(step5Progress, SNAP_LOCK_BOTTOM_MOTION.settleStart, 1),
  );
}

// The preview always flips the flat dieline before folding, regardless of which side is printed.
const FOLDING_CARTON_FLIP_TIER_COUNT = 4;
export const FOLDING_CARTON_UI_QUANTIZE_STEPS =
  FOLDING_CARTON_TIMELINE_STEP_COUNT * 2 + FOLDING_CARTON_FLIP_TIER_COUNT;
export const FOLDING_CARTON_FLIP_PHASE_PROGRESS =
  FOLDING_CARTON_FLIP_TIER_COUNT / FOLDING_CARTON_UI_QUANTIZE_STEPS;
export const FOLDING_CARTON_OPEN_UI_PROGRESS =
  FOLDING_CARTON_FLIP_PHASE_PROGRESS +
  FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS * (1 - FOLDING_CARTON_FLIP_PHASE_PROGRESS);

/** 将 UI 拉条进度映射为折叠时间轴进度（翻转阶段内保持 0） */
export function resolveFoldingCartonFoldTimelineProgress(uiProgress: number): number {
  const clamped = Math.min(1, Math.max(0, uiProgress));
  if (clamped <= FOLDING_CARTON_FLIP_PHASE_PROGRESS) {
    return 0;
  }
  return (clamped - FOLDING_CARTON_FLIP_PHASE_PROGRESS) / (1 - FOLDING_CARTON_FLIP_PHASE_PROGRESS);
}

function makeTimelineFlatHingeLine(
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
  start: { x: number; y: number },
  end: { x: number; y: number },
): { start: TimelineVec3; end: TimelineVec3 } {
  return {
    start: toFlatPosition(start),
    end: toFlatPosition(end),
  };
}

function getFoldingCartonAncestorFoldChain(
  faceId: FoldingCartonFaceId,
): readonly FoldingCartonFoldMetadata[] {
  const chain: FoldingCartonFoldMetadata[] = [];
  let meta = getFoldMetadata(faceId);
  while (meta.parentFaceId) {
    chain.unshift(meta);
    meta = getFoldMetadata(meta.parentFaceId);
  }
  return chain;
}

function resolveFoldingCartonFoldHingeLine(
  fold: FoldingCartonFoldMetadata,
  boundsByFaceId: FoldingCartonBoundsByFaceId,
  outlinesByFaceId: FoldingCartonOutlinesByFaceId,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
): { start: TimelineVec3; end: TimelineVec3 } {
  const parentBounds = fold.parentFaceId ? boundsByFaceId[fold.parentFaceId] : null;
  const childBounds = boundsByFaceId[fold.faceId];
  if (!parentBounds) {
    throw new Error(`Missing parent bounds for fold ${fold.faceId}.`);
  }

  if (fold.hingeEdge === 'none') {
    const parentOutline = outlinesByFaceId[fold.parentFaceId!];
    const childOutline = outlinesByFaceId[fold.faceId];
    if (parentOutline && childOutline) {
      const sharedPoints = parentOutline.filter((parentPoint) =>
        childOutline.some(
          (childPoint) =>
            Math.hypot(parentPoint.x - childPoint.x, parentPoint.y - childPoint.y) <= 0.001,
        ),
      );
      let start: FoldingCartonOutlinePoint | null = null;
      let end: FoldingCartonOutlinePoint | null = null;
      let maxDistance = 0;
      for (let left = 0; left < sharedPoints.length; left += 1) {
        for (let right = left + 1; right < sharedPoints.length; right += 1) {
          const distance = Math.hypot(
            sharedPoints[left]!.x - sharedPoints[right]!.x,
            sharedPoints[left]!.y - sharedPoints[right]!.y,
          );
          if (distance > maxDistance) {
            maxDistance = distance;
            start = sharedPoints[left]!;
            end = sharedPoints[right]!;
          }
        }
      }
      if (start && end) {
        return makeTimelineFlatHingeLine(toFlatPosition, start, end);
      }
    }
    throw new Error(`Missing shared contour hinge for ${fold.faceId}.`);
  }

  switch (fold.hingeEdge) {
    case 'left':
      return makeTimelineFlatHingeLine(
        toFlatPosition,
        { x: parentBounds.minX, y: parentBounds.minY },
        { x: parentBounds.minX, y: parentBounds.maxY },
      );
    case 'right':
      return makeTimelineFlatHingeLine(
        toFlatPosition,
        { x: parentBounds.maxX, y: parentBounds.minY },
        { x: parentBounds.maxX, y: parentBounds.maxY },
      );
    case 'top':
      return makeTimelineFlatHingeLine(
        toFlatPosition,
        { x: parentBounds.minX, y: parentBounds.minY },
        { x: parentBounds.maxX, y: parentBounds.minY },
      );
    case 'bottom':
      return makeTimelineFlatHingeLine(
        toFlatPosition,
        { x: parentBounds.minX, y: parentBounds.maxY },
        { x: parentBounds.maxX, y: parentBounds.maxY },
      );
    case 'tuck': {
      const tuckBounds = childBounds ?? parentBounds;
      const tuckY = fold.faceId === 'HT1' ? tuckBounds.maxY : tuckBounds.minY;
      return makeTimelineFlatHingeLine(
        toFlatPosition,
        { x: tuckBounds.minX, y: tuckY },
        { x: tuckBounds.maxX, y: tuckY },
      );
    }
    default:
      throw new Error(`Unsupported hinge edge for ${fold.faceId}.`);
  }
}

function resolveBottomFlapFoldAngleDeg(fold: FoldingCartonFoldMetadata): number {
  return fold.foldGroup === 'bottom-main-tuck' ? -90 : -fold.closedAngleDeg;
}

function createFoldingCartonKinematicRotations(
  foldMetadata: readonly FoldingCartonFoldMetadata[],
  boundsByFaceId: FoldingCartonBoundsByFaceId,
  outlinesByFaceId: FoldingCartonOutlinesByFaceId,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
  progress: number,
  angleResolver: FoldingCartonKinematicAngleResolver,
  timelineProgress?: number,
): Map<FoldingCartonFaceId, FoldingCartonTimelineFoldRotation> {
  const rotations = new Map<FoldingCartonFaceId, FoldingCartonTimelineFoldRotation>();
  for (const fold of foldMetadata) {
    if (!fold.parentFaceId) {
      continue;
    }
    const step = FOLDING_CARTON_OPEN_FOLD_STEP[fold.faceId] ?? fold.stackingOrder;
    const stepProgress =
      timelineProgress !== undefined
        ? resolveFoldingCartonFaceFoldStepProgress(timelineProgress, fold.faceId)
        : resolveFoldingCartonKinematicStepProgress(progress, step);
    const hinge = resolveFoldingCartonFoldHingeLine(
      fold,
      boundsByFaceId,
      outlinesByFaceId,
      toFlatPosition,
    );
    const effectiveAngleRad = angleResolver(fold, stepProgress);
    const fullAngleRad = angleResolver(fold, 1);
    rotations.set(fold.faceId, {
      step,
      angleRad: fullAngleRad,
      effectiveAngleRad,
      start: hinge.start,
      end: hinge.end,
    });
  }
  return rotations;
}

function getFoldingCartonKinematicRotationSequence(
  faceId: FoldingCartonFaceId,
  rotations: ReadonlyMap<FoldingCartonFaceId, FoldingCartonTimelineFoldRotation>,
): readonly FoldingCartonTimelineFoldRotation[] {
  return getFoldingCartonAncestorFoldChain(faceId).flatMap((fold) => {
    const rotation = rotations.get(fold.faceId);
    return rotation ? [rotation] : [];
  });
}

function applyFoldingCartonKinematicRotationsToPoint(
  point: TimelineVec3,
  rotations: readonly FoldingCartonTimelineFoldRotation[],
): TimelineVec3 {
  let current = point;
  const applied: AppliedFoldingCartonTimelineFoldRotation[] = [];
  for (const rotation of rotations) {
    const effectiveAngleRad = rotation.effectiveAngleRad ?? rotation.angleRad;
    const start = applyFoldingCartonKinematicRotationsToPoint(rotation.start, applied);
    const end = applyFoldingCartonKinematicRotationsToPoint(rotation.end, applied);
    current = timelineRotatePointAroundLine(current, start, end, effectiveAngleRad);
    applied.push({ ...rotation, effectiveAngleRad });
  }
  return current;
}

function applyFoldingCartonKinematicRotationsToNormal(
  normal: TimelineVec3,
  rotations: readonly FoldingCartonTimelineFoldRotation[],
): TimelineVec3 {
  let current = normal;
  const applied: AppliedFoldingCartonTimelineFoldRotation[] = [];
  for (const rotation of rotations) {
    const effectiveAngleRad = rotation.effectiveAngleRad ?? rotation.angleRad;
    const start = applyFoldingCartonKinematicRotationsToPoint(rotation.start, applied);
    const end = applyFoldingCartonKinematicRotationsToPoint(rotation.end, applied);
    current = timelineRotateVec3AroundAxis(
      current,
      [end[0] - start[0], end[1] - start[1], end[2] - start[2]],
      effectiveAngleRad,
    );
    applied.push({ ...rotation, effectiveAngleRad });
  }
  return timelineNormalizeVec3(current);
}

function resolveKinematicPreviewEdgeMode(
  progress: number,
  target: 'open' | 'closed',
): FoldingCartonPreviewMode {
  if (progress <= 0) {
    return 'flat';
  }
  if (progress >= 1) {
    return target;
  }
  return target === 'open' ? 'open' : 'closed';
}

function resolveKinematicTimelineFaceVisibility(
  faceId: FoldingCartonFaceId,
  globalProgress: number,
): boolean {
  if (globalProgress <= 0) {
    return resolveFaceVisibility(faceId, 'flat');
  }
  if (globalProgress >= 1) {
    return resolveFaceVisibility(faceId, 'closed');
  }
  if (faceId === 'FB1') {
    return resolveFoldingCartonTimelineStepProgress(globalProgress, 5) < 1;
  }
  if (faceId === 'HL') {
    if (globalProgress >= FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS) {
      return false;
    }
    return resolveFoldingCartonTimelineStepProgress(globalProgress, 1) < 0.92;
  }
  return true;
}

function resolveKinematicTimelineEdgeMode(globalProgress: number): FoldingCartonPreviewMode {
  if (globalProgress <= 0) {
    return 'flat';
  }
  if (globalProgress >= 1) {
    return 'closed';
  }
  return 'open';
}

function createKinematicPieceConfig(
  fold: FoldingCartonFoldMetadata,
  toFlatPosition: (point: { x: number; y: number }) => readonly [number, number, number],
  rotations: ReadonlyMap<FoldingCartonFaceId, FoldingCartonTimelineFoldRotation>,
  progress: number,
  target: 'open' | 'closed',
  timelineProgress?: number,
): FoldingCartonPreviewPieceConfig {
  const flatConfig = createFlatFoldPieceConfig(fold, toFlatPosition);
  const sequence = getFoldingCartonKinematicRotationSequence(fold.faceId, rotations);
  const normal = applyFoldingCartonKinematicRotationsToNormal(flatConfig.normal, sequence);
  const resolvedTimelineProgress = timelineProgress ?? progress;
  return {
    fold,
    foldState: createFoldState(Math.min(1, Math.max(0, resolvedTimelineProgress))),
    visible:
      timelineProgress === undefined
        ? progress >= 1
          ? resolveFaceVisibility(fold.faceId, target)
          : progress <= 0
            ? resolveFaceVisibility(fold.faceId, 'flat')
            : fold.faceId === 'HL'
              ? progress < 0.92
              : true
        : resolveKinematicTimelineFaceVisibility(fold.faceId, timelineProgress),
    normal,
    position: (point, bounds) =>
      applyFoldingCartonKinematicRotationsToPoint(flatConfig.position(point, bounds), sequence),
  };
}

// ---------------------------------------------------------------------------
// 运动学时间轴：按 fold tree 累积铰链旋转生成位姿
// ---------------------------------------------------------------------------
function buildFoldingCartonKinematicTimelineModel(
  length: number,
  width: number,
  height: number,
  progress: number,
  target: 'open' | 'closed',
  angleResolver: FoldingCartonKinematicAngleResolver,
  boardThicknessMm?: number | null,
  timelineProgress?: number,
  foldingCartonStyle?: FoldingCartonStyle | null,
): FoldingCartonPreviewModel {
  const resolvedStyle = resolveFoldingCartonPreviewStyle(foldingCartonStyle);
  const geometry = getFoldingCartonGeometryForStyle(resolvedStyle, length, width, height);
  const foldMetadata = getActiveFoldingCartonFoldMetadata(resolvedStyle);
  const resolvedBoardThicknessMm = resolveFoldingCartonBoardThicknessMm(boardThicknessMm);
  const boundsByFaceId = Object.fromEntries(
    geometry.pieces.map((piece) => [piece.id, piece.bounds]),
  ) as FoldingCartonBoundsByFaceId;
  const outlinesByFaceId = Object.fromEntries(
    geometry.pieces.map((piece) => [piece.id, piece.outline]),
  ) as FoldingCartonOutlinesByFaceId;

  const frontBounds = findBounds(geometry, 'F');
  const leftBounds = findBounds(geometry, 'FR');
  const boxLength = boundsWidth(frontBounds);
  const boxWidth = boundsWidth(leftBounds);
  const boxHeight = boundsHeight(frontBounds);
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

  const rotations = createFoldingCartonKinematicRotations(
    foldMetadata,
    boundsByFaceId,
    outlinesByFaceId,
    toFlatPosition,
    progress,
    angleResolver,
    timelineProgress,
  );
  const edgeMode =
    timelineProgress === undefined
      ? resolveKinematicPreviewEdgeMode(progress, target)
      : resolveKinematicTimelineEdgeMode(timelineProgress);
  const pieceConfigs = foldMetadata.map((fold) =>
    createKinematicPieceConfig(fold, toFlatPosition, rotations, progress, target, timelineProgress),
  );

  const faces = pieceConfigs.map((config) => {
    const piece = geometry.pieces.find((entry) => entry.id === config.fold.faceId);
    if (!piece) {
      throw new Error(`Missing Folding Carton preview piece for ${config.fold.faceId}.`);
    }
    const bounds = piece.bounds;
    const sourceOutline = piece.outline.length >= 3 ? piece.outline : rectPoints(bounds);
    const outline = resolveFoldingCartonPreviewOutline(
      resolvedStyle,
      config.fold.faceId,
      sourceOutline,
    );
    const vertices: FoldingCartonPreviewFace['vertices'] = outline.map((point) => ({
      position: config.position(point, bounds),
      uv: makeUv(point, geometry.bounds, textureSizeMm),
    }));
    const innerVertices = buildInnerVertices(vertices, config.normal, resolvedBoardThicknessMm);
    const edgeFaces = buildEdgeFaces(
      config.fold.faceId,
      vertices,
      innerVertices,
      outline,
      geometry.creaseLines,
      bounds,
      edgeMode,
      {
        boxLength,
        boxWidth,
        faceTopY: Math.max(...vertices.map((vertex) => vertex.position[1])),
      },
    );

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
    textureSizeMm,
    boxSizeMm: {
      length: boxLength,
      width: boxWidth,
      height: boxHeight,
    },
    boardThicknessMm: resolvedBoardThicknessMm,
    foldingCartonStyle: resolvedStyle,
  };
}

function isFoldingCartonTopFlapFaceId(faceId: FoldingCartonFaceId): boolean {
  return FOLDING_CARTON_TOP_FLAP_FACE_IDS.has(faceId);
}

function isFoldingCartonBottomFlapFaceId(faceId: FoldingCartonFaceId): boolean {
  return FOLDING_CARTON_BOTTOM_FLAP_FACE_IDS.has(faceId);
}

function isFoldingCartonBottomTuckFaceId(faceId: FoldingCartonFaceId): boolean {
  return faceId === 'FB1';
}

function createBodyOnlyKinematicAngleResolver(): FoldingCartonKinematicAngleResolver {
  return (fold, stepProgress) => {
    if (
      isFoldingCartonTopFlapFaceId(fold.faceId) ||
      isFoldingCartonBottomFlapFaceId(fold.faceId) ||
      isFoldingCartonBottomTuckFaceId(fold.faceId)
    ) {
      return 0;
    }
    return ((fold.closedAngleDeg * Math.PI) / 180) * stepProgress;
  };
}

function distancePointToSegment(
  point: TimelineVec3,
  start: TimelineVec3,
  end: TimelineVec3,
): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const dz = end[2] - start[2];
  const lengthSq = dx * dx + dy * dy + dz * dz;
  if (lengthSq <= 1e-12) {
    return Math.hypot(point[0] - start[0], point[1] - start[1], point[2] - start[2]);
  }
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy + (point[2] - start[2]) * dz) /
        lengthSq,
    ),
  );
  const px = start[0] + dx * t;
  const py = start[1] + dy * t;
  const pz = start[2] + dz * t;
  return Math.hypot(point[0] - px, point[1] - py, point[2] - pz);
}

function resolveConnectedHingeLine3D(
  parentFace: FoldingCartonPreviewFace,
  childFace: FoldingCartonPreviewFace,
  tolerance = 0.15,
): { start: TimelineVec3; end: TimelineVec3 } | null {
  const matched: TimelineVec3[] = [];
  for (const parentVertex of parentFace.vertices) {
    for (const childVertex of childFace.vertices) {
      const distance = Math.hypot(
        parentVertex.position[0] - childVertex.position[0],
        parentVertex.position[1] - childVertex.position[1],
        parentVertex.position[2] - childVertex.position[2],
      );
      if (distance <= tolerance) {
        matched.push(parentVertex.position);
      }
    }
  }
  if (matched.length < 2) {
    return null;
  }

  let start = matched[0]!;
  let end = matched[1]!;
  let maxSpan = 0;
  for (let left = 0; left < matched.length; left += 1) {
    for (let right = left + 1; right < matched.length; right += 1) {
      const span = Math.hypot(
        matched[left]![0] - matched[right]![0],
        matched[left]![1] - matched[right]![1],
        matched[left]![2] - matched[right]![2],
      );
      if (span > maxSpan) {
        maxSpan = span;
        start = matched[left]!;
        end = matched[right]!;
      }
    }
  }
  return maxSpan <= 1e-8 ? null : { start, end };
}

function resolveParentChildCreaseHingeLine3D(
  parentFace: FoldingCartonPreviewFace,
  childFace: FoldingCartonPreviewFace,
): { start: TimelineVec3; end: TimelineVec3 } | null {
  const childPositions = childFace.vertices.map((vertex) => vertex.position);
  if (childPositions.length === 0) {
    return null;
  }

  let bestEdge: { start: TimelineVec3; end: TimelineVec3 } | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const parentVertices = parentFace.vertices;
  for (let index = 0; index < parentVertices.length; index += 1) {
    const nextIndex = (index + 1) % parentVertices.length;
    const start = parentVertices[index]!.position;
    const end = parentVertices[nextIndex]!.position;
    const score =
      childPositions.reduce(
        (sum, position) => sum + distancePointToSegment(position, start, end),
        0,
      ) / childPositions.length;
    if (score < bestScore) {
      bestScore = score;
      bestEdge = { start, end };
    }
  }
  return bestEdge;
}

export function resolveFoldingCartonBottomHingeVertices(
  parentFace: FoldingCartonPreviewFace,
  rootV: number,
): readonly [FoldingCartonPreviewVertex, FoldingCartonPreviewVertex] | null {
  // Resolve the wall edge in immutable dieline coordinates. Nearest-edge
  // searches in posed 3D space can switch to a cut edge as the flap folds back.
  let edge: readonly [FoldingCartonPreviewVertex, FoldingCartonPreviewVertex] | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestSpan = 0;
  for (let i = 0; i < parentFace.vertices.length; i++) {
    const a = parentFace.vertices[i]!;
    const b = parentFace.vertices[(i + 1) % parentFace.vertices.length]!;
    const span = Math.abs(a.uv[0] - b.uv[0]);
    if (Math.abs(a.uv[1] - b.uv[1]) > 1e-8 || span < 1e-8) {
      continue;
    }
    const distance = Math.abs(a.uv[1] - rootV);
    if (
      distance < bestDistance - 1e-8 ||
      (Math.abs(distance - bestDistance) < 1e-8 && span > bestSpan)
    ) {
      bestDistance = distance;
      bestSpan = span;
      edge = a.uv[0] > b.uv[0] ? [a, b] : [b, a];
    }
  }
  return edge;
}

function resolveFoldHingeLine3D(
  parentFace: FoldingCartonPreviewFace,
  childFace: FoldingCartonPreviewFace,
  hingeEdge: FoldingCartonFoldEdge,
): { start: TimelineVec3; end: TimelineVec3 } | null {
  if (hingeEdge === 'bottom') {
    const rootV = Math.max(...childFace.vertices.map((vertex) => vertex.uv[1]));
    const edge = resolveFoldingCartonBottomHingeVertices(parentFace, rootV);
    if (edge) {
      return { start: edge[0].position, end: edge[1].position };
    }
  }
  return (
    resolveTopTuckSharedCreaseHingeLine3D(parentFace, childFace) ??
    resolveConnectedHingeLine3D(parentFace, childFace) ??
    resolveParentChildCreaseHingeLine3D(parentFace, childFace) ??
    resolveFaceHingeLine3D(parentFace, hingeEdge)
  );
}

function resolveTopTuckSharedCreaseHingeLine3D(
  parentFace: FoldingCartonPreviewFace,
  childFace: FoldingCartonPreviewFace,
  tolerance = 0.15,
): { start: TimelineVec3; end: TimelineVec3 } | null {
  if (parentFace.sourceFaceId !== 'HT2' || childFace.sourceFaceId !== 'HT1') {
    return null;
  }

  let bestEdge: { start: TimelineVec3; end: TimelineVec3 } | null = null;
  let bestLength = 0;
  for (let index = 0; index < childFace.vertices.length; index += 1) {
    const nextIndex = (index + 1) % childFace.vertices.length;
    const start = childFace.vertices[index]!.position;
    const end = childFace.vertices[nextIndex]!.position;
    const startDistance = closestDistanceToPreviewVertices(start, parentFace.vertices);
    const endDistance = closestDistanceToPreviewVertices(end, parentFace.vertices);
    if (startDistance > tolerance || endDistance > tolerance) {
      continue;
    }

    const length = Math.hypot(start[0] - end[0], start[1] - end[1], start[2] - end[2]);
    if (length > bestLength) {
      bestLength = length;
      bestEdge = { start, end };
    }
  }

  return bestLength <= 1e-8 ? null : bestEdge;
}

function closestDistanceToPreviewVertices(
  position: TimelineVec3,
  vertices: readonly FoldingCartonPreviewVertex[],
): number {
  return vertices.reduce((bestDistance, vertex) => {
    const distance = Math.hypot(
      position[0] - vertex.position[0],
      position[1] - vertex.position[1],
      position[2] - vertex.position[2],
    );
    return Math.min(bestDistance, distance);
  }, Number.POSITIVE_INFINITY);
}

function resolveFaceHingeLine3D(
  referenceFace: FoldingCartonPreviewFace,
  hingeEdge: FoldingCartonFoldEdge,
): { start: TimelineVec3; end: TimelineVec3 } | null {
  const positions = referenceFace.vertices.map((vertex) => vertex.position);
  if (positions.length < 2) {
    return null;
  }

  const pickEdge = (
    axisIndex: 0 | 1 | 2,
    edge: 'min' | 'max',
    tolerance = 0.05,
  ): { start: TimelineVec3; end: TimelineVec3 } | null => {
    const axisValues = positions.map((position) => position[axisIndex]);
    const edgeValue = edge === 'min' ? Math.min(...axisValues) : Math.max(...axisValues);
    const onEdge = positions.filter(
      (position) => Math.abs(position[axisIndex] - edgeValue) <= tolerance,
    );
    if (onEdge.length < 2) {
      return null;
    }
    const xValues = onEdge.map((position) => position[0]);
    const zValues = onEdge.map((position) => position[2]);
    const yValues = onEdge.map((position) => position[1]);
    const spreadX = Math.max(...xValues) - Math.min(...xValues);
    const spreadZ = Math.max(...zValues) - Math.min(...zValues);
    if (spreadX >= spreadZ) {
      const y = yValues.reduce((sum, value) => sum + value, 0) / yValues.length;
      const z = zValues.reduce((sum, value) => sum + value, 0) / zValues.length;
      return {
        start: [Math.min(...xValues), y, z],
        end: [Math.max(...xValues), y, z],
      };
    }
    const x = xValues.reduce((sum, value) => sum + value, 0) / xValues.length;
    const y = yValues.reduce((sum, value) => sum + value, 0) / yValues.length;
    return {
      start: [x, y, Math.min(...zValues)],
      end: [x, y, Math.max(...zValues)],
    };
  };

  switch (hingeEdge) {
    case 'left':
      return pickEdge(0, 'min');
    case 'right':
      return pickEdge(0, 'max');
    case 'top':
      return pickEdge(1, 'max');
    case 'bottom':
      return pickEdge(1, 'min');
    case 'tuck':
      return pickEdge(1, 'max');
    default:
      return null;
  }
}

function rotatePreviewFaceAboutHinge(
  face: FoldingCartonPreviewFace,
  hingeStart: TimelineVec3,
  hingeEnd: TimelineVec3,
  angleRad: number,
  boardThicknessMm: number,
): FoldingCartonPreviewFace {
  if (Math.abs(angleRad) <= 1e-8) {
    return face;
  }
  const vertices = face.vertices.map((vertex) => ({
    ...vertex,
    position: timelineRotatePointAroundLine(vertex.position, hingeStart, hingeEnd, angleRad),
  }));
  const normal = timelineRotateVec3AroundAxis(
    face.normal,
    [hingeEnd[0] - hingeStart[0], hingeEnd[1] - hingeStart[1], hingeEnd[2] - hingeStart[2]],
    angleRad,
  );
  return rebuildFaceGeometry(face, vertices, normal, boardThicknessMm);
}

// ---------------------------------------------------------------------------
// 局部 tip 弯（共用）：Snap 舌尖 / Auto 主耳 / Auto 侧翼 tip
// zone 解析按轮廓各写；弯折执行只走 applyInteriorTipFlex。
// ---------------------------------------------------------------------------

/**
 * 沿 hinge→tip 方向积分弯曲顶点（√distance 权重，尖端弯得更多）。
 * 原 Snap 舌算法，现为 Snap + Auto 耳共用内核。
 */
function bendInteriorTipVertices(
  vertices: readonly FoldingCartonPreviewVertex[],
  tongueVertexIndices: ReadonlySet<number>,
  hingeStart: TimelineVec3,
  hingeEnd: TimelineVec3,
  tangent: THREE.Vector3,
  maxTongueDistance: number,
  totalAngleRad: number,
): {
  vertices: readonly FoldingCartonPreviewVertex[];
  rotationAngles: ReadonlyMap<number, number>;
} {
  const hingeOrigin = new THREE.Vector3(...hingeStart);
  const hingeAxis = new THREE.Vector3(...hingeEnd).sub(hingeOrigin).normalize();
  const bendDirection = new THREE.Vector3().crossVectors(hingeAxis, tangent).normalize();
  const rotationAngles = new Map<number, number>();

  const bentVertices = vertices.map((vertex, index) => {
    if (!tongueVertexIndices.has(index)) {
      return vertex;
    }

    const sourcePosition = new THREE.Vector3(...vertex.position);
    const fromHinge = sourcePosition.clone().sub(hingeOrigin);
    const axisDistance = fromHinge.dot(hingeAxis);
    const tongueDistance = Math.min(maxTongueDistance, Math.max(0, fromHinge.dot(tangent)));
    const normalizedDistance = tongueDistance / maxTongueDistance;
    const integrationSteps = Math.max(1, Math.ceil(normalizedDistance * 32));
    const integrationStepLength = tongueDistance / integrationSteps;
    let tangentDistance = 0;
    let bendDistance = 0;
    for (let step = 0; step < integrationSteps; step += 1) {
      const sampleProgress = normalizedDistance * ((step + 0.5) / integrationSteps);
      const sampleAngle = totalAngleRad * Math.sqrt(sampleProgress);
      tangentDistance += Math.cos(sampleAngle) * integrationStepLength;
      bendDistance += Math.sin(sampleAngle) * integrationStepLength;
    }
    const rotationAngle = totalAngleRad * Math.sqrt(normalizedDistance);
    const basePosition = hingeOrigin.clone().addScaledVector(hingeAxis, axisDistance);
    const offPlaneOffset = sourcePosition
      .clone()
      .sub(basePosition)
      .addScaledVector(tangent, -tongueDistance)
      .applyAxisAngle(hingeAxis, rotationAngle);
    const position = basePosition
      .addScaledVector(tangent, tangentDistance)
      .addScaledVector(bendDirection, bendDistance)
      .add(offPlaneOffset);
    rotationAngles.set(index, rotationAngle);

    return {
      ...vertex,
      position: positionFromVector(position),
    };
  });

  return { vertices: bentVertices, rotationAngles };
}

/** tip 弯区域：哪些顶点、绕哪条 hinge、朝 tip 的 tangent。 */
type InteriorTipFlexZone = {
  tongueVertexIndices: ReadonlySet<number>;
  hingeStart: TimelineVec3;
  hingeEnd: TimelineVec3;
  tangent: THREE.Vector3;
  maxTongueDistance: number;
};

/**
 * 对已解析的 flex zone 施加 tip 弯：±angle 各算一次，取更朝盒内的一侧，
 * 并同步厚度内表面。flexAngleDeg ≤ 0 时原样返回。
 */
function applyInteriorTipFlex(
  model: FoldingCartonPreviewModel,
  face: FoldingCartonPreviewFace,
  flexZone: InteriorTipFlexZone,
  flexAngleDeg: number,
): FoldingCartonPreviewModel {
  if (flexAngleDeg <= 0) {
    return model;
  }

  const { tongueVertexIndices, hingeStart, hingeEnd, tangent, maxTongueDistance } = flexZone;
  const flexAngleRad = (flexAngleDeg * Math.PI) / 180;
  const hingeAxis = new THREE.Vector3(...hingeEnd)
    .sub(new THREE.Vector3(...hingeStart))
    .normalize();

  const positiveBend = bendInteriorTipVertices(
    face.vertices,
    tongueVertexIndices,
    hingeStart,
    hingeEnd,
    tangent,
    maxTongueDistance,
    flexAngleRad,
  );
  const negativeBend = bendInteriorTipVertices(
    face.vertices,
    tongueVertexIndices,
    hingeStart,
    hingeEnd,
    tangent,
    maxTongueDistance,
    -flexAngleRad,
  );
  const interiorDirection = new THREE.Vector3(...face.normal).multiplyScalar(-1).normalize();
  const averageInteriorDisplacement = (vertices: readonly FoldingCartonPreviewVertex[]) =>
    [...tongueVertexIndices].reduce((sum, index) => {
      const displacement = new THREE.Vector3(...vertices[index]!.position).sub(
        new THREE.Vector3(...face.vertices[index]!.position),
      );
      return sum + displacement.dot(interiorDirection);
    }, 0) / tongueVertexIndices.size;
  const selectedBend =
    averageInteriorDisplacement(positiveBend.vertices) >=
    averageInteriorDisplacement(negativeBend.vertices)
      ? positiveBend
      : negativeBend;

  const vertices = selectedBend.vertices;
  const innerVertices = face.innerVertices.map((innerVertex, index) => {
    const rotationAngle = selectedBend.rotationAngles.get(index);
    if (rotationAngle === undefined) {
      return innerVertex;
    }

    const thicknessOffset = new THREE.Vector3(...innerVertex.position)
      .sub(new THREE.Vector3(...face.vertices[index]!.position))
      .applyAxisAngle(hingeAxis, rotationAngle);
    return {
      ...innerVertex,
      position: positionFromVector(
        new THREE.Vector3(...vertices[index]!.position).add(thicknessOffset),
      ),
    };
  });

  return replacePreviewFace(
    model,
    rebuildFaceGeometry(face, vertices, face.normal, model.boardThicknessMm, innerVertices),
  );
}

// ---------------------------------------------------------------------------
// Snap Lock：舌 tip zone + 整面 bend 入口 + receiver 内收
// ---------------------------------------------------------------------------

function resolveSnapLockTongueFlexZone(face: FoldingCartonPreviewFace): InteriorTipFlexZone | null {
  if (face.sourceFaceId !== 'FRB' && face.sourceFaceId !== 'FB' && face.sourceFaceId !== 'FLB') {
    return null;
  }

  const uvTolerance = 1e-6;
  const hingeUvV = Math.max(...face.vertices.map((vertex) => vertex.uv[1]));
  const hingeIndices = face.vertices
    .map((vertex, index) => ({ index, uv: vertex.uv }))
    .filter(({ uv }) => Math.abs(uv[1] - hingeUvV) <= uvTolerance)
    .sort((a, b) => a.uv[0] - b.uv[0]);
  if (hingeIndices.length < 2) {
    return null;
  }

  let tongueVertexIndices: ReadonlySet<number>;
  let hingeStartVector: THREE.Vector3;
  let hingeEndVector: THREE.Vector3;

  if (face.sourceFaceId === 'FB') {
    const rows: Array<{
      uvV: number;
      vertices: Array<{ index: number; uv: readonly [number, number] }>;
    }> = [];
    face.vertices.forEach((vertex, index) => {
      let row = rows.find((candidate) => Math.abs(candidate.uvV - vertex.uv[1]) <= uvTolerance);
      if (!row) {
        row = { uvV: vertex.uv[1], vertices: [] };
        rows.push(row);
      }
      row.vertices.push({ index, uv: vertex.uv });
    });
    const pairedRows = rows
      .filter((row) => row.vertices.length >= 2)
      .map((row) => ({
        ...row,
        vertices: row.vertices.sort((a, b) => a.uv[0] - b.uv[0]),
      }))
      .sort((a, b) => b.uvV - a.uvV);
    const shoulderRow = pairedRows[SNAP_LOCK_MAIN_TONGUE_CURVE_SEGMENTS];
    if (!shoulderRow) {
      return null;
    }

    tongueVertexIndices = new Set(
      face.vertices.flatMap((vertex, index) =>
        vertex.uv[1] < shoulderRow.uvV - uvTolerance ? [index] : [],
      ),
    );
    const shoulderStart = shoulderRow.vertices[0]!;
    const shoulderEnd = shoulderRow.vertices[shoulderRow.vertices.length - 1]!;
    hingeStartVector = new THREE.Vector3(...face.vertices[shoulderStart.index]!.position);
    hingeEndVector = new THREE.Vector3(...face.vertices[shoulderEnd.index]!.position);
  } else {
    const nonHingeVertices = face.vertices
      .map((vertex, index) => ({ index, uv: vertex.uv }))
      .filter(({ uv }) => uv[1] < hingeUvV - uvTolerance);
    if (nonHingeVertices.length === 0) {
      return null;
    }

    const shoulder = nonHingeVertices.reduce((closest, candidate) =>
      candidate.uv[1] > closest.uv[1] ? candidate : closest,
    );
    tongueVertexIndices = new Set(
      nonHingeVertices.flatMap(({ index, uv }) => {
        const isPastShoulder = uv[1] < shoulder.uv[1] - uvTolerance;
        const isOnHookSide =
          face.sourceFaceId === 'FRB'
            ? uv[0] <= shoulder.uv[0] + uvTolerance
            : uv[0] >= shoulder.uv[0] - uvTolerance;
        return isPastShoulder && isOnHookSide ? [index] : [];
      }),
    );

    const shoulderCenter = new THREE.Vector3(...face.vertices[shoulder.index]!.position);
    const primaryHingeStart = new THREE.Vector3(...face.vertices[hingeIndices[0]!.index]!.position);
    const primaryHingeEnd = new THREE.Vector3(
      ...face.vertices[hingeIndices[hingeIndices.length - 1]!.index]!.position,
    );
    const primaryHingeAxis = primaryHingeEnd.sub(primaryHingeStart).normalize();
    hingeStartVector = shoulderCenter.clone().addScaledVector(primaryHingeAxis, -0.5);
    hingeEndVector = shoulderCenter.clone().addScaledVector(primaryHingeAxis, 0.5);
  }

  if (tongueVertexIndices.size === 0) {
    return null;
  }

  const hingeAxis = hingeEndVector.clone().sub(hingeStartVector).normalize();
  const tipUvV = Math.min(...[...tongueVertexIndices].map((index) => face.vertices[index]!.uv[1]));
  const tipVertices = [...tongueVertexIndices]
    .map((index) => face.vertices[index]!)
    .filter((vertex) => Math.abs(vertex.uv[1] - tipUvV) <= uvTolerance);
  const tipCenter = tipVertices
    .reduce((sum, vertex) => sum.add(new THREE.Vector3(...vertex.position)), new THREE.Vector3())
    .multiplyScalar(1 / tipVertices.length);
  const hingeCenter = hingeStartVector.clone().add(hingeEndVector).multiplyScalar(0.5);
  const tangent = tipCenter.sub(hingeCenter);
  tangent.addScaledVector(hingeAxis, -tangent.dot(hingeAxis)).normalize();
  const maxTongueDistance = Math.max(
    ...[...tongueVertexIndices].map((index) =>
      new THREE.Vector3(...face.vertices[index]!.position).sub(hingeCenter).dot(tangent),
    ),
  );
  if (maxTongueDistance <= 1e-8 || tangent.lengthSq() <= 1e-8) {
    return null;
  }

  return {
    tongueVertexIndices,
    hingeStart: positionFromVector(hingeStartVector),
    hingeEnd: positionFromVector(hingeEndVector),
    tangent,
    maxTongueDistance,
  };
}

/** Snap 舌尖 bend：zone 由 UV shoulder 解析，执行走共用 applyInteriorTipFlex。 */
function applySnapLockTongueFlex(
  model: FoldingCartonPreviewModel,
  faceId: SnapLockTongueFaceId,
  flexAngleDeg: number,
): FoldingCartonPreviewModel {
  if (flexAngleDeg <= 0) {
    return model;
  }
  const face = getPreviewFace(model, faceId);
  const flexZone = resolveSnapLockTongueFlexZone(face);
  if (!flexZone) {
    return model;
  }
  return applyInteriorTipFlex(model, face, flexZone, flexAngleDeg);
}

function insetSnapLockReceiverFace(
  model: FoldingCartonPreviewModel,
  globalProgress: number,
): FoldingCartonPreviewModel {
  const step5Progress = resolveFoldingCartonTimelineStepProgress(globalProgress, 5);
  const insetProgress = smoothUnitIntervalProgress(
    step5Progress,
    SNAP_LOCK_BOTTOM_MOTION.settleStart,
    1,
  );
  if (insetProgress <= 0) {
    return model;
  }

  const receiverFace = getPreviewFace(model, 'HB');
  const insetDistanceMm =
    (model.boardThicknessMm + SNAP_LOCK_RECEIVER_INSET_CLEARANCE_MM) * insetProgress;
  const inset = new THREE.Vector3(...receiverFace.normal).multiplyScalar(-insetDistanceMm);
  return replacePreviewFace(
    model,
    translatePreviewFace(receiverFace, positionFromVector(inset), model.boardThicknessMm),
  );
}

function containSnapLockBottomPaperThickness(
  model: FoldingCartonPreviewModel,
): FoldingCartonPreviewModel {
  let result = model;
  for (const [faceId, wallId] of [
    ['HB', 'H'],
    ['FRB', 'FR'],
    ['FLB', 'FL'],
    ['FB', 'F'],
  ] as const) {
    const face = getPreviewFace(result, faceId);
    const wall = getPreviewFace(result, wallId);
    const foldAmount = smoothUnitIntervalProgress(
      1 - new THREE.Vector3(...face.normal).dot(new THREE.Vector3(...wall.normal)),
      0,
      1,
    );
    if (foldAmount <= 0) {
      continue;
    }
    const walls = (['H', 'FR', 'F', 'FL'] as const).map((id) => getPreviewFace(result, id));
    const outer: FoldingCartonPreviewVertex[] = [];
    const inner: FoldingCartonPreviewVertex[] = [];
    face.vertices.forEach((vertex, index) => {
      const innerVertex = face.innerVertices[index]!;
      const outside = new THREE.Vector3(...vertex.position);
      const inside = new THREE.Vector3(...innerVertex.position);
      // Seat against every inner wall, including the adjacent walls at cut edges.
      // Move both ends of each paper-thickness segment together so its length
      // and the already bent tongue normals survive the edge allowance.
      for (const boundary of walls) {
        const origin = new THREE.Vector3(...boundary.vertices[0]!.position);
        const normal = new THREE.Vector3(...boundary.normal);
        const distance = Math.max(
          outside.clone().sub(origin).dot(normal),
          inside.clone().sub(origin).dot(normal),
        );
        const penetration =
          distance + model.boardThicknessMm + SNAP_LOCK_RECEIVER_INSET_CLEARANCE_MM;
        if (penetration > 0) {
          outside.addScaledVector(normal, -penetration * foldAmount);
          inside.addScaledVector(normal, -penetration * foldAmount);
        }
      }
      outer.push({ ...vertex, position: positionFromVector(outside) });
      inner.push({ ...innerVertex, position: positionFromVector(inside) });
    });
    result = replacePreviewFace(
      result,
      rebuildFaceGeometry(face, outer, face.normal, model.boardThicknessMm, inner),
    );
  }
  return result;
}

function applyBottomFlapHingeProgress(
  model: FoldingCartonPreviewModel,
  globalProgress: number,
  faceIds: ReadonlySet<FoldingCartonFaceId> = FOLDING_CARTON_BOTTOM_FLAP_FACE_IDS,
  resolveFaceProgress: (
    globalProgress: number,
    faceId: FoldingCartonFaceId,
  ) => number = resolveFoldingCartonFaceFoldStepProgress,
  resolveFaceAngleDeg: (fold: FoldingCartonFoldMetadata) => number = resolveBottomFlapFoldAngleDeg,
): FoldingCartonPreviewModel {
  let nextModel = model;
  const orderedFaceIds: FoldingCartonFaceId[] = ['FB2', 'FRB', 'FLB', 'FB1', 'HB', 'FB'];

  for (const faceId of orderedFaceIds) {
    if (!faceIds.has(faceId)) {
      continue;
    }
    const fold = getFoldMetadata(faceId);
    if (!fold.parentFaceId) {
      continue;
    }

    const faceStepProgress = resolveFaceProgress(globalProgress, faceId);
    if (faceStepProgress <= 0) {
      continue;
    }

    const parentFace = getPreviewFace(nextModel, fold.parentFaceId);
    const face = getPreviewFace(nextModel, faceId);
    const hinge = resolveFoldHingeLine3D(parentFace, face, fold.hingeEdge);
    if (!hinge) {
      continue;
    }

    const angleDeg = resolveFaceAngleDeg(fold) * faceStepProgress;
    const angleRad = (angleDeg * Math.PI) / 180;
    if (faceId === 'FB2') {
      const fb2Before = getPreviewFace(nextModel, 'FB2');
      nextModel = replacePreviewFace(
        nextModel,
        rotatePreviewFaceAboutHinge(
          getPreviewFace(nextModel, 'FB2'),
          hinge.start,
          hinge.end,
          angleRad,
          nextModel.boardThicknessMm,
        ),
      );
      {
        const fb2After = getPreviewFace(nextModel, 'FB2');
        nextModel = replacePreviewFace(
          nextModel,
          transformFaceWithRigidFrameDelta(
            getPreviewFace(nextModel, 'FB1'),
            fb2Before,
            fb2After,
            nextModel.boardThicknessMm,
          ),
        );
      }
      continue;
    }
    nextModel = replacePreviewFace(
      nextModel,
      rotatePreviewFaceAboutHinge(
        face,
        hinge.start,
        hinge.end,
        angleRad,
        nextModel.boardThicknessMm,
      ),
    );
  }

  return nextModel;
}

function rotateTopFlapFacesAboutHinge(
  model: FoldingCartonPreviewModel,
  faceIds: readonly FoldingCartonFaceId[],
  angleDeltaDeg: number,
): FoldingCartonPreviewModel {
  if (Math.abs(angleDeltaDeg) <= 1e-8) {
    return model;
  }
  const angleRad = (angleDeltaDeg * Math.PI) / 180;
  let nextModel = model;
  for (const faceId of faceIds) {
    const fold = getFoldMetadata(faceId);
    if (!fold.parentFaceId) {
      continue;
    }
    const parentFace = getPreviewFace(nextModel, fold.parentFaceId);
    const face = getPreviewFace(nextModel, faceId);
    const hinge = resolveFoldHingeLine3D(parentFace, face, fold.hingeEdge);
    if (!hinge) {
      continue;
    }
    nextModel = replacePreviewFace(
      nextModel,
      rotatePreviewFaceAboutHinge(
        face,
        hinge.start,
        hinge.end,
        angleRad,
        nextModel.boardThicknessMm,
      ),
    );
  }
  return nextModel;
}

function applyCloseTopFlapProgress(
  model: FoldingCartonPreviewModel,
  globalProgress: number,
): FoldingCartonPreviewModel {
  const dustProgress = resolveUnitIntervalProgress(globalProgress, 0.625, 0.75);
  const lidProgress = resolveUnitIntervalProgress(globalProgress, 0.75, 1);
  let nextModel = rotateTopFlapFacesAboutHinge(model, ['FRT', 'FLT'], -90 * dustProgress);
  if (lidProgress > 0) {
    const lidBefore = getPreviewFace(nextModel, 'HT2');
    nextModel = rotateTopFlapFacesAboutHinge(nextModel, ['HT2'], -90 * lidProgress);
    nextModel = replacePreviewFace(
      nextModel,
      transformFaceWithRigidFrameDelta(
        getPreviewFace(nextModel, 'HT1'),
        lidBefore,
        getPreviewFace(nextModel, 'HT2'),
        nextModel.boardThicknessMm,
      ),
    );
    // Keep the tongue with its lid initially, then turn it vertical before it
    // reaches the front rim. It settles to 90 degrees as the lid finishes closing.
    nextModel = rotateTopFlapFacesAboutHinge(
      nextModel,
      ['HT1'],
      (180 - 90 * lidProgress) * smoothUnitIntervalProgress(lidProgress, 0.4, 0.6),
    );
  }

  return nextModel;
}

function rotateFoldingCartonFaceWithChildren(
  model: FoldingCartonPreviewModel,
  faceId: FoldingCartonFaceId,
  childFaceIds: readonly FoldingCartonFaceId[],
  angleRad: number,
  hingeInsetMm = 0,
): FoldingCartonPreviewModel {
  if (Math.abs(angleRad) <= 1e-8) {
    return model;
  }
  const fold = getFoldMetadata(faceId);
  if (!fold.parentFaceId) {
    return model;
  }
  const parentFace = getPreviewFace(model, fold.parentFaceId);
  const faceBefore = getPreviewFace(model, faceId);
  const hinge = resolveFoldHingeLine3D(parentFace, faceBefore, fold.hingeEdge);
  if (!hinge) {
    return model;
  }

  // A folded-back flap sits against the wall interior, not its printed surface.
  const insetHingePoint = (point: TimelineVec3): TimelineVec3 => [
    point[0] - parentFace.normal[0] * hingeInsetMm,
    point[1] - parentFace.normal[1] * hingeInsetMm,
    point[2] - parentFace.normal[2] * hingeInsetMm,
  ];
  const faceAfter = rotatePreviewFaceAboutHinge(
    faceBefore,
    insetHingePoint(hinge.start),
    insetHingePoint(hinge.end),
    angleRad,
    model.boardThicknessMm,
  );
  let nextModel = replacePreviewFace(model, faceAfter);
  for (const childFaceId of childFaceIds) {
    nextModel = replacePreviewFace(
      nextModel,
      transformFaceWithRigidFrameDelta(
        getPreviewFace(nextModel, childFaceId),
        faceBefore,
        faceAfter,
        nextModel.boardThicknessMm,
      ),
    );
  }
  return nextModel;
}

// ---------------------------------------------------------------------------
// Auto Lock 底部：胶片贴合、组内收、耳咬合、侧翼内折、pair 角求解
// ---------------------------------------------------------------------------
function rotateAutoLockGlueTabTowardMatePlane(
  model: FoldingCartonPreviewModel,
  tabFaceId: 'HBR' | 'FBR',
  mateFaceId: 'FRB' | 'FLB',
): FoldingCartonPreviewModel {
  const fold = getFoldMetadata(tabFaceId);
  if (!fold.parentFaceId) {
    return model;
  }
  const parentFace = getPreviewFace(model, fold.parentFaceId);
  const tabFace = getPreviewFace(model, tabFaceId);
  const mateFace = getPreviewFace(model, mateFaceId);
  const hinge = resolveFoldHingeLine3D(parentFace, tabFace, fold.hingeEdge);
  if (!hinge) {
    return model;
  }

  const axis = new THREE.Vector3(
    hinge.end[0] - hinge.start[0],
    hinge.end[1] - hinge.start[1],
    hinge.end[2] - hinge.start[2],
  ).normalize();
  const tabNormal = new THREE.Vector3(...tabFace.normal).normalize();
  // The tab's inner surface is glued to the mate's outer surface, so their
  // outer normals must agree in the locked pose.
  const targetNormal = new THREE.Vector3(...mateFace.normal).normalize();
  const cross = new THREE.Vector3().crossVectors(tabNormal, targetNormal);
  const angleRad = Math.atan2(
    axis.dot(cross),
    THREE.MathUtils.clamp(tabNormal.dot(targetNormal), -1, 1),
  );
  const alternateAngleRad = angleRad >= 0 ? angleRad - Math.PI * 2 : angleRad + Math.PI * 2;
  const bodyWallFaceId = getFoldMetadata(fold.parentFaceId).parentFaceId;
  const bodyWallFace = bodyWallFaceId ? getPreviewFace(model, bodyWallFaceId) : null;
  const candidateAngles =
    Math.abs(Math.PI - Math.abs(angleRad)) <= 1e-6 ? [angleRad, alternateAngleRad] : [angleRad];
  const candidates = candidateAngles.map((candidateAngleRad) => {
    const face = rotatePreviewFaceAboutHinge(
      tabFace,
      hinge.start,
      hinge.end,
      candidateAngleRad,
      model.boardThicknessMm,
    );
    return {
      face,
      outwardDistance: bodyWallFace ? maximumSolidSignedDistanceToFacePlane(face, bodyWallFace) : 0,
    };
  });
  const interiorCandidate = candidates.reduce((best, candidate) =>
    candidate.outwardDistance < best.outwardDistance ? candidate : best,
  );

  return replacePreviewFace(model, interiorCandidate.face);
}

function translatePreviewFace(
  face: FoldingCartonPreviewFace,
  offset: readonly [number, number, number],
  boardThicknessMm: number,
): FoldingCartonPreviewFace {
  return rebuildFaceGeometry(
    face,
    face.vertices.map((vertex) => ({
      ...vertex,
      position: [
        vertex.position[0] + offset[0],
        vertex.position[1] + offset[1],
        vertex.position[2] + offset[2],
      ],
    })),
    face.normal,
    boardThicknessMm,
  );
}

type AutoLockWallContainmentConstraint = {
  wallFaceId: 'H' | 'FR' | 'F' | 'FL';
  containedFaceIds: ReadonlyArray<'HB' | 'HBR' | 'FRB' | 'FB' | 'FBR' | 'FLB'>;
};

const AUTO_LOCK_BOTTOM_CONTAINMENT_GROUPS: ReadonlyArray<{
  faceIds: ReadonlyArray<'HB' | 'HBR' | 'FRB' | 'FB' | 'FBR' | 'FLB'>;
  constraints: readonly AutoLockWallContainmentConstraint[];
}> = [
  {
    faceIds: ['HB', 'HBR', 'FRB'],
    constraints: [
      { wallFaceId: 'H', containedFaceIds: ['HB'] },
      { wallFaceId: 'FR', containedFaceIds: ['FRB'] },
    ],
  },
  {
    faceIds: ['FB', 'FBR', 'FLB'],
    constraints: [
      { wallFaceId: 'F', containedFaceIds: ['FB'] },
      { wallFaceId: 'FL', containedFaceIds: ['FLB'] },
    ],
  },
] as const;

function maximumSolidSignedDistanceToFacePlane(
  face: FoldingCartonPreviewFace,
  planeFace: FoldingCartonPreviewFace,
): number {
  const planeOrigin = new THREE.Vector3(...planeFace.vertices[0]!.position);
  const planeNormal = new THREE.Vector3(...planeFace.normal).normalize();
  return Math.max(
    ...[...face.vertices, ...face.innerVertices].map((vertex) =>
      new THREE.Vector3(...vertex.position).sub(planeOrigin).dot(planeNormal),
    ),
  );
}

function insetAutoLockBottomGroupsInsideBody(
  model: FoldingCartonPreviewModel,
  progress: number,
): FoldingCartonPreviewModel {
  if (progress <= 0) {
    return model;
  }

  let nextModel = model;
  for (const group of AUTO_LOCK_BOTTOM_CONTAINMENT_GROUPS) {
    const inset = new THREE.Vector3();

    // Project the rigid glue group into both adjacent wall half-spaces. Moving the
    // whole group preserves the diagonal glue joint while compensating for board thickness.
    for (let iteration = 0; iteration < group.constraints.length * 2; iteration += 1) {
      for (const constraint of group.constraints) {
        const wallFace = getPreviewFace(nextModel, constraint.wallFaceId);
        const wallNormal = new THREE.Vector3(...wallFace.normal).normalize();
        const maximumSignedDistance = Math.max(
          ...constraint.containedFaceIds.map((faceId) =>
            maximumSolidSignedDistanceToFacePlane(getPreviewFace(nextModel, faceId), wallFace),
          ),
        );
        const remainingOutwardDistance =
          maximumSignedDistance +
          nextModel.boardThicknessMm +
          AUTO_LOCK_BOTTOM_RENDER_CLEARANCE_MM +
          inset.dot(wallNormal);
        if (remainingOutwardDistance > 0) {
          inset.addScaledVector(wallNormal, -remainingOutwardDistance);
        }
      }
    }

    inset.multiplyScalar(progress);
    if (inset.lengthSq() <= 1e-12) {
      continue;
    }
    const offset = positionFromVector(inset);
    nextModel = replacePreviewFaces(
      nextModel,
      group.faceIds.map((faceId) =>
        translatePreviewFace(getPreviewFace(nextModel, faceId), offset, nextModel.boardThicknessMm),
      ),
    );
  }

  return nextModel;
}

function resolveAutoLockMainEarFlexZone(
  face: FoldingCartonPreviewFace,
): InteriorTipFlexZone | null {
  if (face.sourceFaceId !== 'HB' && face.sourceFaceId !== 'FB') {
    return null;
  }
  if (face.vertices.length < 4) {
    return null;
  }

  const hingeUvV = Math.max(...face.vertices.map((vertex) => vertex.uv[1]));
  const tipUvV = Math.min(...face.vertices.map((vertex) => vertex.uv[1]));
  const freeSpan = hingeUvV - tipUvV;
  if (freeSpan <= 1e-6) {
    return null;
  }

  const shoulderUvV = tipUvV + freeSpan * 0.37;
  const shoulderBand = freeSpan * 0.1;
  const shoulderEntries = face.vertices
    .map((vertex, index) => ({ index, uv: vertex.uv, position: vertex.position }))
    .filter((entry) => Math.abs(entry.uv[1] - shoulderUvV) <= shoulderBand)
    .sort((left, right) => left.uv[0] - right.uv[0]);

  let hingeStartVector: THREE.Vector3;
  let hingeEndVector: THREE.Vector3;
  if (shoulderEntries.length >= 2) {
    hingeStartVector = new THREE.Vector3(...shoulderEntries[0]!.position);
    hingeEndVector = new THREE.Vector3(...shoulderEntries[shoulderEntries.length - 1]!.position);
  } else {
    const nearest = face.vertices
      .map((vertex, index) => ({
        index,
        uv: vertex.uv,
        position: vertex.position,
        distance: Math.abs(vertex.uv[1] - shoulderUvV),
      }))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, Math.min(4, face.vertices.length))
      .sort((left, right) => left.uv[0] - right.uv[0]);
    if (nearest.length < 2) {
      return null;
    }
    hingeStartVector = new THREE.Vector3(...nearest[0]!.position);
    hingeEndVector = new THREE.Vector3(...nearest[nearest.length - 1]!.position);
  }
  if (hingeStartVector.distanceToSquared(hingeEndVector) <= 1e-10) {
    return null;
  }

  const tongueVertexIndices = new Set(
    face.vertices.flatMap((vertex, index) => (vertex.uv[1] < shoulderUvV - 1e-4 ? [index] : [])),
  );
  if (tongueVertexIndices.size === 0) {
    return null;
  }

  const tipCenter = [...tongueVertexIndices]
    .reduce(
      (sum, index) => sum.add(new THREE.Vector3(...face.vertices[index]!.position)),
      new THREE.Vector3(),
    )
    .multiplyScalar(1 / tongueVertexIndices.size);
  const hingeCenter = hingeStartVector.clone().add(hingeEndVector).multiplyScalar(0.5);
  const hingeAxis = hingeEndVector.clone().sub(hingeStartVector).normalize();
  const tangent = tipCenter.clone().sub(hingeCenter);
  tangent.addScaledVector(hingeAxis, -tangent.dot(hingeAxis));
  if (tangent.lengthSq() <= 1e-10) {
    return null;
  }
  tangent.normalize();
  const maxTongueDistance = Math.max(
    ...[...tongueVertexIndices].map((index) =>
      new THREE.Vector3(...face.vertices[index]!.position).sub(hingeCenter).dot(tangent),
    ),
    1e-6,
  );

  return {
    tongueVertexIndices,
    hingeStart: positionFromVector(hingeStartVector),
    hingeEnd: positionFromVector(hingeEndVector),
    tangent,
    maxTongueDistance,
  };
}

/** Auto 主耳向内卷：角度 = (名义 + underbite 额外) × progress。 */
function flexAutoLockMainEarInward(
  model: FoldingCartonPreviewModel,
  faceId: 'HB' | 'FB',
  progress: number,
  extraInwardAngleDeg = 0,
): FoldingCartonPreviewModel {
  if (progress <= 0) {
    return model;
  }
  const face = getPreviewFace(model, faceId);
  const flexZone = resolveAutoLockMainEarFlexZone(face);
  if (!flexZone) {
    return model;
  }
  const flexAngleDeg = (AUTO_LOCK_MAIN_EAR_INWARD_ANGLE_DEG + extraInwardAngleDeg) * progress;
  return applyInteriorTipFlex(model, face, flexZone, flexAngleDeg);
}

/**
 * Pull HB/FB free-edge ear tips toward each other in the bottom plane so the two
 * 小耳朵 clasp (咬合), with FB slightly more interior for under-bite stacking.
 */
function claspAutoLockMainEarTips(
  model: FoldingCartonPreviewModel,
  progress: number,
): FoldingCartonPreviewModel {
  if (progress <= 0) {
    return model;
  }

  const backFace = getPreviewFace(model, 'HB');
  const frontFace = getPreviewFace(model, 'FB');
  const backZone = resolveAutoLockMainEarFlexZone(backFace);
  const frontZone = resolveAutoLockMainEarFlexZone(frontFace);
  if (!backZone || !frontZone) {
    return model;
  }

  const tipCenter = (face: FoldingCartonPreviewFace, indices: ReadonlySet<number>): THREE.Vector3 =>
    [...indices]
      .reduce(
        (sum, index) => sum.add(new THREE.Vector3(...face.vertices[index]!.position)),
        new THREE.Vector3(),
      )
      .multiplyScalar(1 / indices.size);

  const backTip = tipCenter(backFace, backZone.tongueVertexIndices);
  const frontTip = tipCenter(frontFace, frontZone.tongueVertexIndices);
  const midPoint = backTip.clone().add(frontTip).multiplyScalar(0.5);
  const outwardNormal = new THREE.Vector3(...backFace.normal).normalize();
  // FB ear sits half a board more interior so the two ears bite as stacked hooks.
  const underBiteMm = model.boardThicknessMm * 0.55 * progress;

  const pullEar = (
    face: FoldingCartonPreviewFace,
    indices: ReadonlySet<number>,
    tip: THREE.Vector3,
    interiorSign: number,
  ): FoldingCartonPreviewFace => {
    const pull = midPoint
      .clone()
      .sub(tip)
      .multiplyScalar(0.72 * progress);
    pull.addScaledVector(outwardNormal, -interiorSign * underBiteMm);
    const vertices = face.vertices.map((vertex, index) => {
      if (!indices.has(index)) {
        return vertex;
      }
      return {
        ...vertex,
        position: positionFromVector(new THREE.Vector3(...vertex.position).add(pull)),
      };
    });
    const innerVertices = face.innerVertices.map((vertex, index) => {
      if (!indices.has(index)) {
        return vertex;
      }
      return {
        ...vertex,
        position: positionFromVector(new THREE.Vector3(...vertex.position).add(pull)),
      };
    });
    return rebuildFaceGeometry(face, vertices, face.normal, model.boardThicknessMm, innerVertices);
  };

  let nextModel = replacePreviewFace(
    model,
    pullEar(backFace, backZone.tongueVertexIndices, backTip, 0),
  );
  nextModel = replacePreviewFace(
    nextModel,
    pullEar(getPreviewFace(nextModel, 'FB'), frontZone.tongueVertexIndices, frontTip, 1),
  );
  return nextModel;
}

function resolveAutoLockSideMateTipFlexZone(
  face: FoldingCartonPreviewFace,
): InteriorTipFlexZone | null {
  if (face.sourceFaceId !== 'FRB' && face.sourceFaceId !== 'FLB') {
    return null;
  }
  if (face.vertices.length < 3) {
    return null;
  }

  const hingeUvV = Math.max(...face.vertices.map((vertex) => vertex.uv[1]));
  const tipUvV = Math.min(...face.vertices.map((vertex) => vertex.uv[1]));
  const freeSpan = hingeUvV - tipUvV;
  if (freeSpan <= 1e-6) {
    return null;
  }

  // Only the outer free tip (dieline arrow region), not the glue/wall half.
  const shoulderUvV = tipUvV + freeSpan * 0.28;
  const shoulderBand = freeSpan * 0.1;
  const shoulderEntries = face.vertices
    .map((vertex, index) => ({ index, uv: vertex.uv, position: vertex.position }))
    .filter((entry) => Math.abs(entry.uv[1] - shoulderUvV) <= shoulderBand)
    .sort((left, right) => left.uv[0] - right.uv[0]);
  if (shoulderEntries.length < 2) {
    const nearest = face.vertices
      .map((vertex, index) => ({
        index,
        uv: vertex.uv,
        position: vertex.position,
        distance: Math.abs(vertex.uv[1] - shoulderUvV),
      }))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 3)
      .sort((left, right) => left.uv[0] - right.uv[0]);
    if (nearest.length < 2) {
      return null;
    }
    shoulderEntries.length = 0;
    shoulderEntries.push(...nearest);
  }

  const hingeStartVector = new THREE.Vector3(...shoulderEntries[0]!.position);
  const hingeEndVector = new THREE.Vector3(
    ...shoulderEntries[shoulderEntries.length - 1]!.position,
  );
  if (hingeStartVector.distanceToSquared(hingeEndVector) <= 1e-10) {
    return null;
  }

  const tongueVertexIndices = new Set(
    face.vertices.flatMap((vertex, index) => (vertex.uv[1] < shoulderUvV - 1e-4 ? [index] : [])),
  );
  if (tongueVertexIndices.size === 0) {
    return null;
  }

  const hingeAxis = hingeEndVector.clone().sub(hingeStartVector).normalize();
  const tipCenter = [...tongueVertexIndices]
    .reduce(
      (sum, index) => sum.add(new THREE.Vector3(...face.vertices[index]!.position)),
      new THREE.Vector3(),
    )
    .multiplyScalar(1 / tongueVertexIndices.size);
  const hingeCenter = hingeStartVector.clone().add(hingeEndVector).multiplyScalar(0.5);
  const tangent = tipCenter.clone().sub(hingeCenter);
  tangent.addScaledVector(hingeAxis, -tangent.dot(hingeAxis));
  if (tangent.lengthSq() <= 1e-10) {
    return null;
  }
  tangent.normalize();
  const maxTongueDistance = Math.max(
    ...[...tongueVertexIndices].map((index) =>
      new THREE.Vector3(...face.vertices[index]!.position).sub(hingeCenter).dot(tangent),
    ),
    1e-6,
  );

  return {
    tongueVertexIndices,
    hingeStart: positionFromVector(hingeStartVector),
    hingeEnd: positionFromVector(hingeEndVector),
    tangent,
    maxTongueDistance,
  };
}

/** Auto 侧翼 free tip 轻卷。 */
function flexAutoLockSideMateTipInward(
  model: FoldingCartonPreviewModel,
  faceId: 'FRB' | 'FLB',
  progress: number,
): FoldingCartonPreviewModel {
  if (progress <= 0) {
    return model;
  }
  const face = getPreviewFace(model, faceId);
  const flexZone = resolveAutoLockSideMateTipFlexZone(face);
  if (!flexZone) {
    return model;
  }
  return applyInteriorTipFlex(
    model,
    face,
    flexZone,
    AUTO_LOCK_SIDE_MATE_TIP_INWARD_ANGLE_DEG * progress,
  );
}

function seatAutoLockBottomGroupsAtLock(
  model: FoldingCartonPreviewModel,
  progress: number,
): FoldingCartonPreviewModel {
  if (progress <= 0) {
    return model;
  }

  const groupAPlaneFace = getPreviewFace(model, 'HB');
  const groupBPlaneFace = getPreviewFace(model, 'FB');
  const averagePosition = (face: FoldingCartonPreviewFace) => {
    const position = face.vertices.reduce(
      (sum, vertex) => sum.add(new THREE.Vector3(...vertex.position)),
      new THREE.Vector3(),
    );
    return position.multiplyScalar(1 / Math.max(1, face.vertices.length));
  };
  const groupBOutwardNormal = new THREE.Vector3(...groupBPlaneFace.normal).normalize();
  const currentSeparationMm = averagePosition(groupBPlaneFace)
    .sub(averagePosition(groupAPlaneFace))
    .dot(groupBOutwardNormal);
  // The two exterior lock faces touch as adjacent board layers. A two-layer
  // offset puts Group B's hidden mate back outside Group A.
  const targetSeparationMm = Math.max(
    0,
    model.boardThicknessMm - AUTO_LOCK_BOTTOM_RENDER_CLEARANCE_MM,
  );
  const correctionMm = (targetSeparationMm - currentSeparationMm) * progress;
  const groupATongueAnchor = groupAPlaneFace.vertices[AUTO_LOCK_MAIN_TONGUE_ANCHOR_VERTEX_INDEX];
  const groupBTongueAnchor = groupBPlaneFace.vertices[AUTO_LOCK_MAIN_TONGUE_ANCHOR_VERTEX_INDEX];
  const tongueSeatOffset =
    groupATongueAnchor && groupBTongueAnchor
      ? new THREE.Vector3(...groupATongueAnchor.position)
          .sub(new THREE.Vector3(...groupBTongueAnchor.position))
          .projectOnPlane(groupBOutwardNormal)
          .multiplyScalar(progress)
      : new THREE.Vector3();
  const offsetVector = groupBOutwardNormal
    .clone()
    .multiplyScalar(correctionMm)
    .add(tongueSeatOffset);
  if (offsetVector.lengthSq() <= 1e-12) {
    return model;
  }

  const offset = positionFromVector(offsetVector);
  return replacePreviewFaces(
    model,
    (['FB', 'FBR', 'FLB'] as const).map((faceId) =>
      translatePreviewFace(getPreviewFace(model, faceId), offset, model.boardThicknessMm),
    ),
  );
}

function enforceAutoLockGluePairs(
  model: FoldingCartonPreviewModel,
  lockProgress: number,
): FoldingCartonPreviewModel {
  let nextModel = model;
  for (const { tabFaceId, mateFaceId } of getFoldingCartonAutoLockGluePairs()) {
    if (lockProgress <= 0) {
      continue;
    }
    const tabFace = getPreviewFace(nextModel, tabFaceId);
    const mateFace = getPreviewFace(nextModel, mateFaceId);
    if (tabFace.innerVertices.length === 0 || mateFace.vertices.length === 0) {
      continue;
    }

    const mateNormal = new THREE.Vector3(...mateFace.normal).normalize();
    const tabNormal = new THREE.Vector3(...tabFace.normal).normalize();
    const normalAlignment = Math.min(1, Math.max(0, tabNormal.dot(mateNormal)));
    const tabInnerOrigin = new THREE.Vector3(...tabFace.innerVertices[0]!.position);
    const meanSignedDistance =
      mateFace.vertices.reduce(
        (sum, vertex) =>
          sum + new THREE.Vector3(...vertex.position).sub(tabInnerOrigin).dot(mateNormal),
        0,
      ) / mateFace.vertices.length;
    const correctionLimitMm = nextModel.boardThicknessMm * 4 + 0.5;
    const boundedSignedDistance = Math.min(
      correctionLimitMm,
      Math.max(-correctionLimitMm, meanSignedDistance),
    );
    const correction = mateNormal.multiplyScalar(
      -boundedSignedDistance * lockProgress * normalAlignment,
    );
    if (correction.lengthSq() <= 1e-12) {
      continue;
    }

    // Preserve the exterior HB/FB + glue-tab shell. Only seat the mate inward
    // until its outer surface meets the tab's inner surface.
    nextModel = replacePreviewFace(
      nextModel,
      translatePreviewFace(mateFace, positionFromVector(correction), nextModel.boardThicknessMm),
    );
  }
  return nextModel;
}

function measureAutoLockGluePairPlaneGapMm(
  model: FoldingCartonPreviewModel,
  tabFaceId: 'HBR' | 'FBR',
  mateFaceId: 'FRB' | 'FLB',
): number {
  const tabFace = getPreviewFace(model, tabFaceId);
  const mateFace = getPreviewFace(model, mateFaceId);
  const tabInnerOrigin = new THREE.Vector3(...tabFace.innerVertices[0]!.position);
  const mateNormal = new THREE.Vector3(...mateFace.normal).normalize();
  // Only the wall/glue half of the mate is the joint — free tips may curl interior.
  const maxUvV = Math.max(...mateFace.vertices.map((vertex) => vertex.uv[1]));
  const minUvV = Math.min(...mateFace.vertices.map((vertex) => vertex.uv[1]));
  const glueHalfThreshold = minUvV + (maxUvV - minUvV) * 0.4;
  const glueHalfVertices = mateFace.vertices.filter(
    (vertex) => vertex.uv[1] >= glueHalfThreshold - 1e-4,
  );
  const measuredVertices = glueHalfVertices.length > 0 ? glueHalfVertices : mateFace.vertices;
  return Math.max(
    ...measuredVertices.map((vertex) =>
      Math.abs(new THREE.Vector3(...vertex.position).sub(tabInnerOrigin).dot(mateNormal)),
    ),
  );
}

// ---------------------------------------------------------------------------
// 样式组装入口：body+bottom → 连续时间轴 → 对外 timeline API
// ---------------------------------------------------------------------------
function buildAutoLockBodyAndBottomModel(
  length: number,
  width: number,
  height: number,
  globalTimelineProgress: number,
  boardThicknessMm?: number | null,
): FoldingCartonPreviewModel {
  const phase = resolveFoldingCartonAutoLockPhaseProgress(globalTimelineProgress);
  // One shared linkage parameter: as the 45-degree crash-lock opens, the
  // bottom unfolds from 180 to 90 degrees and the tube opens from flat to square.
  const bottomAngleRad = -Math.PI * phase.preFold + (Math.PI / 2) * phase.erection;
  const opening = Math.sin((Math.PI / 2) * phase.erection);
  const sideAngle = -Math.PI + 2 * Math.atan(opening);
  const bodyModel = buildFoldingCartonKinematicTimelineModel(
    length,
    width,
    height,
    1,
    'closed',
    (fold) => {
      if (fold.faceId === 'FR' || fold.faceId === 'FL') {
        return sideAngle * phase.flatTube;
      }
      if (fold.faceId === 'F') {
        return (-Math.PI - sideAngle) * phase.flatTube;
      }
      if (fold.faceId === 'HL') {
        return Math.PI * phase.flatTube;
      }
      return 0;
    },
    boardThicknessMm,
    globalTimelineProgress,
    'auto_lock',
  );
  let model = replacePreviewFace(bodyModel, {
    ...getPreviewFace(bodyModel, 'HL'),
    visible: phase.flatTube < 1,
  });
  // HL folds onto H's inner surface. Moving its hinge inward by one board
  // thickness adds (R*n - n)*thickness to the outer-hinge pose.
  const seamFlap = getPreviewFace(model, 'HL');
  const seamWall = getPreviewFace(model, 'H');
  model = replacePreviewFace(
    model,
    translatePreviewFace(
      seamFlap,
      [
        (seamFlap.normal[0] - seamWall.normal[0]) * model.boardThicknessMm,
        (seamFlap.normal[1] - seamWall.normal[1]) * model.boardThicknessMm,
        (seamFlap.normal[2] - seamWall.normal[2]) * model.boardThicknessMm,
      ],
      model.boardThicknessMm,
    ),
  );
  // The manufactured flat tube encloses two wall layers and three bottom/glue
  // layers. Keep that stack between the walls as the scored hinges fold back.
  const flatStackGap =
    (5 * model.boardThicknessMm + 4 * AUTO_LOCK_BOTTOM_RENDER_CLEARANCE_MM) *
    phase.flatTube *
    (1 - phase.erection);
  const stackedWallIds = new Set<FoldingCartonFaceId>(['FR', 'F']);
  const belongsToStackedWall = (face: FoldingCartonPreviewFace): boolean => {
    let id: FoldingCartonFaceId | null = face.sourceFaceId;
    while (id) {
      if (stackedWallIds.has(id)) {
        return true;
      }
      // FL belongs to the opposite layer even though its kinematic parent is F.
      if (id === 'FL' || id === 'H') {
        return false;
      }
      id = getFoldMetadata(id).parentFaceId ?? null;
    }
    return false;
  };
  model = replacePreviewFaces(
    model,
    model.faces
      .filter(belongsToStackedWall)
      .map((face) => translatePreviewFace(face, [0, 0, -flatStackGap], model.boardThicknessMm)),
  );
  const preFoldHingeInset = model.boardThicknessMm * (1 - phase.erection);
  for (const [mainId, tabId, mateId] of [
    ['HB', 'HBR', 'FRB'],
    ['FB', 'FBR', 'FLB'],
  ] as const) {
    model = rotateFoldingCartonFaceWithChildren(
      model,
      mainId,
      [tabId],
      bottomAngleRad,
      preFoldHingeInset,
    );
    let mateAngle = bottomAngleRad;
    if (phase.flatTube >= 1) {
      // The glue-tab crease must lie in the side-wing plane. Solve the side
      // hinge rotation from that constraint instead of assigning identical angles.
      const main = getPreviewFace(model, mainId);
      const tab = getPreviewFace(model, tabId);
      const mate = getPreviewFace(model, mateId);
      const diagonal = resolveFoldHingeLine3D(main, tab, getFoldMetadata(tabId).hingeEdge)!;
      const mateFold = getFoldMetadata(mateId);
      const hinge = resolveFoldHingeLine3D(
        getPreviewFace(model, mateFold.parentFaceId!),
        mate,
        mateFold.hingeEdge,
      )!;
      const axis = new THREE.Vector3(...hinge.end)
        .sub(new THREE.Vector3(...hinge.start))
        .normalize();
      const d = new THREE.Vector3(...diagonal.end)
        .sub(new THREE.Vector3(...diagonal.start))
        .normalize();
      const n = new THREE.Vector3(...mate.normal);
      const angle = Math.atan2(-d.dot(n), d.dot(new THREE.Vector3().crossVectors(axis, n)));
      mateAngle = [angle - Math.PI, angle, angle + Math.PI].reduce(
        (best, candidate) =>
          Math.abs(candidate - bottomAngleRad) < Math.abs(best - bottomAngleRad) ? candidate : best,
        angle,
      );
    }
    model = rotateFoldingCartonFaceWithChildren(model, mateId, [], mateAngle, preFoldHingeInset);
    if (phase.flatTube >= 1) {
      model = rotateAutoLockGlueTabTowardMatePlane(model, tabId, mateId);
    } else {
      // Swing the diagonal glue tabs through the box interior as the bottom pre-folds.
      model = rotateFoldingCartonFaceWithChildren(model, tabId, [], Math.PI * phase.preFold);
    }
  }
  const glueEngagement = smoothUnitIntervalProgress(phase.flatTube, 0.98, 1);
  model = enforceAutoLockGluePairs(model, glueEngagement);
  const seating = smoothUnitIntervalProgress(phase.erection, 0.8, 1);
  model = insetAutoLockBottomGroupsInsideBody(model, seating);
  model = seatAutoLockBottomGroupsAtLock(model, seating);
  model = enforceAutoLockGluePairs(model, glueEngagement);
  model = applyFoldingCartonBodyPanelSeamWeldProgress(model, seating);

  // Lock finish (dieline colors):
  //   OUTSIDE: HB + HBR (e.g. green glue tab stays flat outside — no extra fold),
  //            FB + FBR, with HB/FB 小耳朵 biting
  //   INSIDE:  FRB (black), FLB (purple) only
  const mainEarProgress = smoothUnitIntervalProgress(phase.bottomLock, 0, 1);
  model = flexAutoLockMainEarInward(model, 'HB', mainEarProgress, 0);
  model = flexAutoLockMainEarInward(
    model,
    'FB',
    mainEarProgress,
    AUTO_LOCK_MAIN_EAR_UNDERBITE_EXTRA_DEG,
  );
  model = claspAutoLockMainEarTips(model, mainEarProgress);

  // The wall/glue half is already seated against HBR/FBR. Rotating the whole
  // side wing here would peel that joint apart. Flex only its unglued free tip.
  const sideInsideProgress = smoothUnitIntervalProgress(phase.bottomLock, 0.18 / 0.28, 1);
  model = flexAutoLockSideMateTipInward(model, 'FRB', sideInsideProgress);
  model = flexAutoLockSideMateTipInward(model, 'FLB', sideInsideProgress);

  return model;
}

function buildFoldingCartonBodyAndBottomModel(
  length: number,
  width: number,
  height: number,
  globalTimelineProgress: number,
  boardThicknessMm?: number | null,
  foldingCartonStyle?: FoldingCartonStyle | null,
): FoldingCartonPreviewModel {
  const resolvedStyle = resolveFoldingCartonPreviewStyle(foldingCartonStyle);
  if (resolvedStyle === 'auto_lock') {
    return buildAutoLockBodyAndBottomModel(
      length,
      width,
      height,
      globalTimelineProgress,
      boardThicknessMm,
    );
  }
  const bodyModel = buildFoldingCartonKinematicTimelineModel(
    length,
    width,
    height,
    1,
    'closed',
    createBodyOnlyKinematicAngleResolver(),
    boardThicknessMm,
    globalTimelineProgress,
    resolvedStyle,
  );
  if (resolvedStyle === 'snap_lock') {
    const resolveSnapLockFaceProgress = (_progress: number, faceId: FoldingCartonFaceId): number =>
      Math.abs(resolveSnapLockBottomFaceAngleDeg(globalTimelineProgress, faceId)) > 1e-8 ? 1 : 0;
    const resolveSnapLockFaceAngleDeg = (fold: FoldingCartonFoldMetadata): number =>
      resolveSnapLockBottomFaceAngleDeg(globalTimelineProgress, fold.faceId);
    let snapModel = applyBottomFlapHingeProgress(
      bodyModel,
      globalTimelineProgress,
      new Set<FoldingCartonFaceId>(['HB']),
      resolveSnapLockFaceProgress,
      resolveSnapLockFaceAngleDeg,
    );
    snapModel = applyBottomFlapHingeProgress(
      snapModel,
      globalTimelineProgress,
      new Set<FoldingCartonFaceId>(['FRB', 'FLB']),
      resolveSnapLockFaceProgress,
      resolveSnapLockFaceAngleDeg,
    );
    snapModel = applyBottomFlapHingeProgress(
      snapModel,
      globalTimelineProgress,
      new Set<FoldingCartonFaceId>(['FB']),
      resolveSnapLockFaceProgress,
      resolveSnapLockFaceAngleDeg,
    );
    for (const faceId of ['FRB', 'FLB', 'FB'] as const) {
      snapModel = applySnapLockTongueFlex(
        snapModel,
        faceId,
        resolveSnapLockTongueFlexAngleDeg(globalTimelineProgress, faceId),
      );
    }
    snapModel = insetSnapLockReceiverFace(snapModel, globalTimelineProgress);
    if (resolveFoldingCartonFaceFoldStepProgress(globalTimelineProgress, 'FL') >= 1) {
      snapModel = weldFoldingCartonBodyPanelSeams(snapModel);
    }
    return containSnapLockBottomPaperThickness(snapModel);
  }
  let model = applyBottomFlapHingeProgress(
    bodyModel,
    globalTimelineProgress,
    new Set<FoldingCartonFaceId>(['FRB', 'FLB']),
  );
  model = applyBottomFlapHingeProgress(
    model,
    globalTimelineProgress,
    new Set<FoldingCartonFaceId>(['FB2']),
  );
  model = applyBottomFlapHingeProgress(
    model,
    globalTimelineProgress,
    new Set<FoldingCartonFaceId>(['FB1']),
    (progress) =>
      smoothUnitIntervalProgress(resolveFoldingCartonTimelineStepProgress(progress, 5), 0.65, 1),
  );
  if (resolveFoldingCartonFaceFoldStepProgress(globalTimelineProgress, 'FL') >= 1) {
    model = weldFoldingCartonBodyPanelSeams(model);
  }
  return model;
}

function buildFoldingCartonContinuousTimelineModel(
  length: number,
  width: number,
  height: number,
  globalProgress: number,
  boardThicknessMm?: number | null,
  foldingCartonStyle?: FoldingCartonStyle | null,
): FoldingCartonPreviewModel {
  if (globalProgress <= FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS) {
    const bodyModel = buildFoldingCartonBodyAndBottomModel(
      length,
      width,
      height,
      globalProgress,
      boardThicknessMm,
      foldingCartonStyle,
    );
    return finalizeFoldingCartonPreviewModel(bodyModel);
  }

  const bodyModel = buildFoldingCartonBodyAndBottomModel(
    length,
    width,
    height,
    FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS,
    boardThicknessMm,
    foldingCartonStyle,
  );
  return finalizeFoldingCartonPreviewModel(applyCloseTopFlapProgress(bodyModel, globalProgress));
}

/**
 * 拉条主入口：progress ∈ [0,1] 连续重建预览模型。
 * 0 = flat，OPEN_END ≈ 开盖，1 = 全闭合。R3F 预览每变 progress 调一次。
 */
export function buildFoldingCartonTimelinePreviewModel(
  length: number,
  width: number,
  height: number,
  progress: number | null | undefined = FOLDING_CARTON_OPEN_TIMELINE_END_PROGRESS,
  boardThicknessMm?: number | null,
  foldingCartonStyle?: FoldingCartonStyle | null,
): FoldingCartonPreviewModel {
  const resolvedProgress = resolveFoldingCartonTimelineProgress(progress);
  if (resolvedProgress <= 0) {
    return buildFoldingCartonPreviewModel(
      length,
      width,
      height,
      'flat',
      boardThicknessMm,
      foldingCartonStyle,
    );
  }

  return buildFoldingCartonContinuousTimelineModel(
    length,
    width,
    height,
    Math.min(1, resolvedProgress),
    boardThicknessMm,
    foldingCartonStyle,
  );
}

export interface FoldingCartonAutoLockGluePairGap extends FoldingCartonAutoLockGluePair {
  gapMm: number;
}

/** 测试/调试：两对胶面的平面间隙（mm），合盖后应接近 0。 */
export function measureFoldingCartonAutoLockGluePairGaps(
  model: FoldingCartonPreviewModel,
): readonly FoldingCartonAutoLockGluePairGap[] {
  return getFoldingCartonAutoLockGluePairs().map(({ tabFaceId, mateFaceId }) => ({
    tabFaceId,
    mateFaceId,
    gapMm: measureAutoLockGluePairPlaneGapMm(model, tabFaceId, mateFaceId),
  }));
}

function averageFoldingCartonFaceVertexPosition(
  face: FoldingCartonPreviewFace,
): readonly [number, number, number] {
  const total = face.vertices.reduce<[number, number, number]>(
    (sum, vertex) => {
      sum[0] += vertex.position[0];
      sum[1] += vertex.position[1];
      sum[2] += vertex.position[2];
      return sum;
    },
    [0, 0, 0],
  );
  const divisor = Math.max(1, face.vertices.length);
  return [total[0] / divisor, total[1] / divisor, total[2] / divisor];
}

export function resolveFoldingCartonBackPanelAnchorMm(
  model: FoldingCartonPreviewModel,
): readonly [number, number, number] | null {
  const backFace = model.faces.find((face) => face.sourceFaceId === 'H');
  if (!backFace) {
    return null;
  }
  return averageFoldingCartonFaceVertexPosition(backFace);
}

/** step1 结束时 H 面中心；折叠锚点应固定在此，避免 closed 静态模型坐标系偏移 */
export function buildFoldingCartonFrozenBackPanelAnchorMm(
  length: number,
  width: number,
  height: number,
  boardThicknessMm?: number | null,
  foldingCartonStyle?: FoldingCartonStyle | null,
): readonly [number, number, number] | null {
  const step1EndModel = buildFoldingCartonTimelinePreviewModel(
    length,
    width,
    height,
    FOLDING_CARTON_STEP1_END_TIMELINE_PROGRESS,
    boardThicknessMm,
    foldingCartonStyle,
  );
  return resolveFoldingCartonBackPanelAnchorMm(step1EndModel);
}
