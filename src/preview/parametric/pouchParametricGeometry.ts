import { BufferAttribute, BufferGeometry, DynamicDrawUsage, type Box3 } from 'three';
import type { PouchAnimationMode, PouchPanelId } from '../../types';

export const LINER_SEAL_DISTANCE_ATTRIBUTE = 'linerSealDistance';

export interface ParametricPouchFace {
  id: PouchPanelId;
  texturePanel: PouchPanelId;
  outside: BufferGeometry;
  inside: BufferGeometry;
  rim: BufferGeometry;
}

export interface ParametricPouchZipper {
  front: BufferGeometry;
  back: BufferGeometry;
  topMm: number;
  bottomMm: number;
  type: 'standard_zipper' | 'powder_proof_zipper';
}

export interface ParametricPouchGeometry {
  faces: readonly ParametricPouchFace[];
  bounds: Box3;
  zipper?: ParametricPouchZipper | undefined;
  update(progress: number, openingProgress?: number): void;
  dispose(): void;
}

export function resolveParametricPouchFillProgress(mode: PouchAnimationMode): number {
  return mode === 'flat' ? 0 : 1;
}

export function resolveParametricPouchOpeningProgress(mode: PouchAnimationMode): number {
  return mode === 'opened' ? 1 : 0;
}

export function writeParametricPouchAttribute(
  geometry: BufferGeometry,
  name: string,
  values: number[],
  size: number,
) {
  const existing = geometry.getAttribute(name);
  if (existing?.array.length === values.length) {
    existing.array.set(values);
    existing.needsUpdate = true;
  } else {
    geometry.setAttribute(
      name,
      new BufferAttribute(new Float32Array(values), size).setUsage(DynamicDrawUsage),
    );
  }
}

export function createParametricPouchGrid(
  cols: number,
  rows: number,
  uv: (col: number, row: number) => [number, number],
) {
  const result = new BufferGeometry();
  const uvs: number[] = [],
    indices: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      uvs.push(...uv(col, row));
      if (row < rows - 1 && col < cols - 1) {
        const a = row * cols + col,
          b = a + 1,
          c = a + cols,
          d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  result.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  for (const name of ['position', 'normal']) {
    result.setAttribute(
      name,
      new BufferAttribute(new Float32Array(cols * rows * 3), 3).setUsage(DynamicDrawUsage),
    );
  }
  result.setIndex(indices);
  return result;
}
