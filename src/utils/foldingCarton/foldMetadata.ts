/**
 * Folding Carton 折叠树（fold tree）与 Auto Lock 胶对。
 *
 * double_tuck 为盒身/顶盖基座；snap_lock / auto_lock 在其上替换底部 face。
 * dieline 命名约定：FR≈视觉左墙，FL≈视觉右墙（历史约定，勿按英文直译）。
 *
 * 运动曲线不在此文件：见 motion/snapLockBottomMotion、motion/autoLockBottomMotion。
 */
import type { FoldingCartonFaceId, FoldingCartonStyle } from '../../types';
import type { FoldingCartonAutoLockGluePair, FoldingCartonFoldMetadata } from './previewTypes';

// ---------------------------------------------------------------------------
/** 双插舌折叠树（snap/auto 的 body+top 基座）。 */
export const DOUBLE_TUCK_FOLD_METADATA: readonly FoldingCartonFoldMetadata[] = [
  {
    faceId: 'HL',
    linkedFaceIds: ['HL'],
    surfaceId: 'right',
    foldGroup: 'glue',
    parentFaceId: 'H',
    hingeEdge: 'left',
    hingeAxis: 'y',
    closedAngleDeg: 180,
    stackingOrder: 5,
  },
  {
    faceId: 'H',
    linkedFaceIds: ['H'],
    surfaceId: 'back',
    foldGroup: 'body',
    parentFaceId: null,
    hingeEdge: 'none',
    hingeAxis: 'y',
    closedAngleDeg: 0,
    stackingOrder: 10,
  },
  {
    faceId: 'FR',
    linkedFaceIds: ['FR'],
    surfaceId: 'left',
    foldGroup: 'body',
    parentFaceId: 'H',
    hingeEdge: 'right',
    hingeAxis: 'y',
    closedAngleDeg: -90,
    stackingOrder: 10,
  },
  {
    faceId: 'F',
    linkedFaceIds: ['F'],
    surfaceId: 'front',
    foldGroup: 'body',
    parentFaceId: 'FR',
    hingeEdge: 'right',
    hingeAxis: 'y',
    closedAngleDeg: -90,
    stackingOrder: 10,
  },
  {
    faceId: 'FL',
    linkedFaceIds: ['FL'],
    surfaceId: 'right',
    foldGroup: 'body',
    parentFaceId: 'F',
    hingeEdge: 'right',
    hingeAxis: 'y',
    closedAngleDeg: -90,
    stackingOrder: 10,
  },
  {
    faceId: 'FRT',
    linkedFaceIds: ['FRT'],
    surfaceId: 'top',
    foldGroup: 'top-dust',
    parentFaceId: 'FR',
    hingeEdge: 'top',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'FLT',
    linkedFaceIds: ['FLT'],
    surfaceId: 'top',
    foldGroup: 'top-dust',
    parentFaceId: 'FL',
    hingeEdge: 'top',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'HT2',
    linkedFaceIds: ['HT1', 'HT2'],
    surfaceId: 'top',
    foldGroup: 'top-inner',
    parentFaceId: 'H',
    hingeEdge: 'top',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 30,
  },
  {
    faceId: 'HT1',
    linkedFaceIds: ['HT1', 'HT2'],
    surfaceId: 'front',
    foldGroup: 'top-main-tuck',
    parentFaceId: 'HT2',
    hingeEdge: 'tuck',
    hingeAxis: 'x',
    closedAngleDeg: 180,
    stackingOrder: 40,
  },
  {
    faceId: 'FRB',
    linkedFaceIds: ['FRB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-dust',
    parentFaceId: 'FR',
    hingeEdge: 'bottom',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'FLB',
    linkedFaceIds: ['FLB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-dust',
    parentFaceId: 'FL',
    hingeEdge: 'bottom',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'FB2',
    linkedFaceIds: ['FB1', 'FB2'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-inner',
    parentFaceId: 'F',
    hingeEdge: 'bottom',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 30,
  },
  {
    faceId: 'FB1',
    linkedFaceIds: ['FB1', 'FB2'],
    surfaceId: 'back',
    foldGroup: 'bottom-main-tuck',
    parentFaceId: 'FB2',
    hingeEdge: 'tuck',
    hingeAxis: 'x',
    closedAngleDeg: 180,
    stackingOrder: 40,
  },
] as const;

/** Snap：去掉 FB1/FB2，换上 HB 槽 + FB 主舌。 */
export const SNAP_LOCK_FOLD_METADATA: readonly FoldingCartonFoldMetadata[] = [
  ...DOUBLE_TUCK_FOLD_METADATA.filter((fold) => fold.faceId !== 'FB2' && fold.faceId !== 'FB1'),
  {
    faceId: 'HB',
    linkedFaceIds: ['HB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-inner',
    parentFaceId: 'H',
    hingeEdge: 'bottom',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 30,
  },
  {
    faceId: 'FB',
    linkedFaceIds: ['FB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-main-tuck',
    parentFaceId: 'F',
    hingeEdge: 'bottom',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 40,
  },
] as const;

// Auto Lock 胶对：HBR↔FRB、FBR↔FLB（预胶合后作为闭链约束）
export const AUTO_LOCK_GLUE_PAIRS: readonly FoldingCartonAutoLockGluePair[] = [
  { tabFaceId: 'HBR', mateFaceId: 'FRB' },
  { tabFaceId: 'FBR', mateFaceId: 'FLB' },
];

export function getFoldingCartonAutoLockGluePairs(): readonly FoldingCartonAutoLockGluePair[] {
  return AUTO_LOCK_GLUE_PAIRS;
}

/** Auto Lock：六块底 + HBR/FBR 胶片。 */
export const AUTO_LOCK_FOLD_METADATA: readonly FoldingCartonFoldMetadata[] = [
  ...DOUBLE_TUCK_FOLD_METADATA.filter(
    (fold) => !['FRB', 'FLB', 'FB2', 'FB1'].includes(fold.faceId),
  ),
  {
    faceId: 'HB',
    linkedFaceIds: ['HB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-inner',
    parentFaceId: 'H',
    hingeEdge: 'bottom',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 30,
  },
  {
    faceId: 'HBR',
    linkedFaceIds: ['HBR'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-glue-tab',
    parentFaceId: 'HB',
    hingeEdge: 'none',
    hingeAxis: 'z',
    closedAngleDeg: 180,
    stackingOrder: 35,
  },
  {
    faceId: 'FRB',
    linkedFaceIds: ['FRB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-dust',
    parentFaceId: 'FR',
    hingeEdge: 'bottom',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
  {
    faceId: 'FB',
    linkedFaceIds: ['FB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-inner',
    parentFaceId: 'F',
    hingeEdge: 'bottom',
    hingeAxis: 'x',
    closedAngleDeg: 90,
    stackingOrder: 30,
  },
  {
    faceId: 'FBR',
    linkedFaceIds: ['FBR'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-glue-tab',
    parentFaceId: 'FB',
    hingeEdge: 'none',
    hingeAxis: 'z',
    closedAngleDeg: 180,
    stackingOrder: 35,
  },
  {
    faceId: 'FLB',
    linkedFaceIds: ['FLB'],
    surfaceId: 'bottom',
    foldGroup: 'bottom-dust',
    parentFaceId: 'FL',
    hingeEdge: 'bottom',
    hingeAxis: 'z',
    closedAngleDeg: 90,
    stackingOrder: 20,
  },
] as const;

/** 跨 style 的 faceId→metadata 查找并集。 */
export const ALL_FOLD_METADATA: readonly FoldingCartonFoldMetadata[] = [
  ...DOUBLE_TUCK_FOLD_METADATA,
  ...SNAP_LOCK_FOLD_METADATA.filter((fold) => fold.faceId === 'HB' || fold.faceId === 'FB'),
  ...AUTO_LOCK_FOLD_METADATA.filter((fold) => fold.faceId === 'HBR' || fold.faceId === 'FBR'),
];

export function resolveFoldingCartonPreviewStyle(
  style: FoldingCartonStyle | null | undefined,
): FoldingCartonStyle {
  return style === 'auto_lock' || style === 'snap_lock' ? style : 'double_tuck';
}

export function getActiveFoldingCartonFoldMetadata(
  style: FoldingCartonStyle | null | undefined,
): readonly FoldingCartonFoldMetadata[] {
  const resolvedStyle = resolveFoldingCartonPreviewStyle(style);
  if (resolvedStyle === 'auto_lock') {
    return AUTO_LOCK_FOLD_METADATA;
  }
  return resolvedStyle === 'snap_lock' ? SNAP_LOCK_FOLD_METADATA : DOUBLE_TUCK_FOLD_METADATA;
}

export function getFoldingCartonFoldMetadata(
  style?: FoldingCartonStyle | null,
): readonly FoldingCartonFoldMetadata[] {
  return getActiveFoldingCartonFoldMetadata(style);
}

/** faceId → 折叠元数据（跨 style 并集）。 */
export function getFoldMetadata(faceId: FoldingCartonFaceId): FoldingCartonFoldMetadata {
  const fold = ALL_FOLD_METADATA.find((entry) => entry.faceId === faceId);
  if (!fold) {
    throw new Error(`Missing Folding Carton fold metadata for ${faceId}.`);
  }
  return fold;
}
