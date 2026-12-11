/**
 * Folding Carton 刀模几何按 style 分发。
 *
 * 2D 编辑器与 3D 预览共用此入口，保证同一 L/W/H + style 下轮廓一致。
 * 注意命名历史：`getFoldingCartonGlueGeometry` 实际是 auto_lock（崩溃锁底）刀模，
 * 不是泛指任意粘底。
 */
import type { FoldingCartonStyle } from '../types';
import {
  getFoldingCartonGeometry,
  type FoldingCartonToolGeometry,
} from './foldingCartonDielineData';
import { getFoldingCartonGlueGeometry } from './foldingCartonGlueDielineData';
import { getFoldingCartonSnapLockGeometry } from './foldingCartonSnapLockDielineData';

/** 按盒底样式返回完整 tool geometry（pieces / crease / bleed）。 */
export function getFoldingCartonGeometryForStyle(
  style: FoldingCartonStyle | undefined,
  length: number,
  width: number,
  height: number,
): FoldingCartonToolGeometry {
  if (style === 'auto_lock') {
    return getFoldingCartonGlueGeometry(length, width, height);
  }

  if (style === 'snap_lock') {
    return getFoldingCartonSnapLockGeometry(length, width, height);
  }

  // double_tuck 及未识别 style 回落双插舌母版。
  return getFoldingCartonGeometry(length, width, height);
}

/** 整张展开网的宽高（mm），用于画布/导出分页估算。 */
export function foldingCartonNetSizeForStyleMm(
  style: FoldingCartonStyle | undefined,
  length: number,
  width: number,
  height: number,
) {
  const geometry = getFoldingCartonGeometryForStyle(style, length, width, height);
  return {
    width: geometry.bounds.maxX - geometry.bounds.minX,
    height: geometry.bounds.maxY - geometry.bounds.minY,
  };
}
