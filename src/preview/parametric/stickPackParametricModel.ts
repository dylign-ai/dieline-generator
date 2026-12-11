import { Box3, BufferGeometry, MathUtils, Vector3 } from 'three';
import type { PouchRenderProductConfig } from '../../types';
import { getStickPackPanels } from '../../utils/stickPackDieline';
import { getStickPackBackSealMm, getStickPackEndSealMm } from '../../utils/stickPackSeals';

import {
  createParametricPouchGrid as grid,
  writeParametricPouchAttribute as writeAttribute,
  type ParametricPouchFace,
} from './pouchParametricGeometry';
import { getFilledPouchDepthFactor } from './pouchParametricSurface';

type Product = Pick<
  PouchRenderProductConfig,
  'width' | 'height' | 'stickPackSealedEnd' | 'stickPackEndSealMm' | 'rollstockFormat'
>;
export type StickPackFaceId = 'front' | 'gusset' | 'rightGusset' | 'leftGusset' | 'back';
export interface StickPackFace extends ParametricPouchFace {
  id: StickPackFaceId;
  texturePanel: 'front' | 'back' | 'gusset';
}
const FILM_THICKNESS_MM = 0.1;
const CIRCUMFERENCE_SAMPLES = 256;
const HEIGHT_SEGMENTS = 32;

/** Arc-length parameterization preserves the developed film width at 2 × lay-flat width. */
function crossSection(width: number, ratio: number) {
  const arc = [0];
  let previous = new Vector3(0, 0, -ratio);
  for (let i = 1; i <= CIRCUMFERENCE_SAMPLES; i++) {
    const angle = (i / CIRCUMFERENCE_SAMPLES) * 2 * Math.PI;
    const point = new Vector3(-Math.sin(angle), 0, -ratio * Math.cos(angle));
    arc.push(arc[i - 1]! + point.distanceTo(previous));
    previous = point;
  }
  const length = arc.at(-1)!;
  const scale = (2 * width) / length;
  return (distance: number) => {
    const target = MathUtils.clamp(distance / (2 * width), 0, 1) * length;
    let lo = 0,
      hi = CIRCUMFERENCE_SAMPLES;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arc[mid]! < target) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const t = (target - arc[lo]!) / (arc[hi]! - arc[lo]!);
    const angle = ((lo + t) / CIRCUMFERENCE_SAMPLES) * 2 * Math.PI;
    return new Vector3(-Math.sin(angle) * scale, 0, -ratio * Math.cos(angle) * scale);
  };
}
/**
 * Five formed surfaces drive the film geometry. Empty retains the factory-sealed
 * end, and Filled bonds the other opening.
 */
export function createStickPackParametricGeometry(product: Product) {
  const { width, height } = product;
  if ([width, height].some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Stick pack dimensions must be finite positive millimetres.');
  }
  const sealWidthMm = getStickPackBackSealMm(width, product.rollstockFormat);
  const backSealClearanceMm = Math.min(2.5, sealWidthMm / 4);
  const endSealMm = getStickPackEndSealMm(product);
  const sealedEnd = product.stickPackSealedEnd;
  // Tiny Roll Film repeat sizes still show a bounded formed reference.
  const sealHeight = Math.min(endSealMm, height * 0.4);
  const thicknessMm = Math.min(FILM_THICKNESS_MM, width / 100, height / 100);
  const emptyRatio = Math.max(0.004, (thicknessMm * 4) / width);
  const maxInflationRatio = Math.min(0.13, (height * 0.1) / width);
  const bodyBottom = sealedEnd === 'bottom' ? height - sealHeight : height;
  const panels = getStickPackPanels({ width, height, sealWidthMm });
  const byId = new Map(panels.map((p) => [p.id, p]));
  const bodyStart = panels[1]!.x;
  const rows = [
    ...new Set([
      ...Array.from({ length: HEIGHT_SEGMENTS + 1 }, (_, i) => (height * i) / HEIGHT_SEGMENTS),
      sealHeight,
      height - sealHeight,
    ]),
  ].sort((a, b) => a - b);
  const records = panels.map((panel) => {
    const isSeal = panel.id === 'leftGusset' || panel.id === 'back';
    const cols = (isSeal ? 8 : panel.id === 'front' ? 48 : 24) + 1;
    const uv = (col: number, row: number): [number, number] => [
      col / (cols - 1),
      1 - rows[row]! / height,
    ];
    const outside = grid(cols, rows.length, uv);
    const inside = isSeal ? new BufferGeometry() : grid(cols, rows.length, uv);
    if (!isSeal) {
      const index = inside.getIndex()!;
      for (let i = 0; i < index.count; i += 3) {
        const b = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, b);
      }
    }
    const face: StickPackFace = {
      id: panel.id,
      texturePanel: isSeal ? 'gusset' : panel.id === 'front' ? 'front' : 'back',
      outside,
      inside,
      rim: new BufferGeometry(),
    };
    return { panel, face, isSeal, cols, uv };
  });
  const bounds = new Box3();
  let lastProgress = -1;
  const update = (value: number) => {
    const progress = Number.isFinite(value) ? MathUtils.clamp(value, 0, 1) : 1;
    if (progress === lastProgress) {
      return;
    }
    const sections = new Map<number, ReturnType<typeof crossSection>>();
    const bodyPoint = (distance: number, y: number) => {
      let section = sections.get(y);
      if (!section) {
        const depth = getFilledPouchDepthFactor(y, height, sealHeight, bodyBottom);
        section = crossSection(width, emptyRatio + maxInflationRatio * progress * depth);
        sections.set(y, section);
      }
      return section(distance).setY(height / 2 - y);
    };
    const point = (id: StickPackFaceId, x: number, y: number) => {
      const panel = byId.get(id)!;
      if (id !== 'leftGusset' && id !== 'back') {
        return bodyPoint(panel.x - bodyStart + x, y);
      }
      // The two back-seal strips form a bonded fin, folded along the back surface.
      const d = id === 'leftGusset' ? sealWidthMm - x : x;
      const s = Math.min(d, width * 0.45);
      const base = bodyPoint(s, y);
      const tangent = bodyPoint(Math.min(2 * width, s + width * 1e-4), y)
        .sub(bodyPoint(Math.max(0, s - width * 1e-4), y))
        .normalize();
      const normal = new Vector3(-tangent.z, 0, tangent.x);
      const join = MathUtils.smoothstep(d, 0, sealWidthMm / 4);
      const clearance = Math.sin(((d / sealWidthMm) * Math.PI) / 2) * backSealClearanceMm;
      const outerOffset = id === 'back' ? 2 * thicknessMm * join : 0;
      return base
        .addScaledVector(normal, clearance + outerOffset)
        .addScaledVector(tangent, Math.max(0, d - s));
    };
    const sample = (id: StickPackFaceId, x: number, y: number) => {
      const panel = byId.get(id)!;
      const dx = Math.min(width, panel.width) * 1e-4,
        dy = height * 1e-4;
      const across = point(id, Math.min(panel.width, x + dx), y).sub(
        point(id, Math.max(0, x - dx), y),
      );
      const down = point(id, x, Math.min(height, y + dy)).sub(point(id, x, Math.max(0, y - dy)));
      return { position: point(id, x, y), normal: down.cross(across).normalize() };
    };
    for (const { panel, face, isSeal, cols, uv } of records) {
      const outside = face.outside.getAttribute('position'),
        normals = face.outside.getAttribute('normal');
      const inside = face.inside.getAttribute('position'),
        innerNormals = face.inside.getAttribute('normal');
      for (let row = 0; row < rows.length; row++) {
        for (let col = 0; col < cols; col++) {
          const i = row * cols + col;
          const { position, normal } = sample(
            face.id,
            (panel.width * col) / (cols - 1),
            rows[row]!,
          );
          outside.setXYZ(i, position.x, position.y, position.z);
          normals.setXYZ(i, normal.x, normal.y, normal.z);
          if (!isSeal) {
            position.addScaledVector(normal, -thicknessMm);
            inside.setXYZ(i, position.x, position.y, position.z);
            innerNormals.setXYZ(i, -normal.x, -normal.y, -normal.z);
          }
        }
      }
      const rimPositions: number[] = [],
        rimUvs: number[] = [];
      const triangle = (a: Vector3, b: Vector3, c: Vector3, tex: Array<[number, number]>) => {
        rimPositions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
        tex.forEach((entry) => rimUvs.push(...entry));
      };
      const finEdge = (x1: number, y1: number, x2: number, y2: number) => {
        const a = point('back', x1, y1),
          b = point('back', x2, y2);
        const c = point('leftGusset', sealWidthMm - x1, y1);
        const d = point('leftGusset', sealWidthMm - x2, y2);
        const ua: [number, number] = [x1 / (2 * sealWidthMm), 1 - y1 / height];
        const ub: [number, number] = [x2 / (2 * sealWidthMm), 1 - y2 / height];
        triangle(a, c, b, [ua, ua, ub]);
        triangle(b, c, d, [ub, ua, ub]);
      };
      if (!isSeal) {
        for (const row of [0, rows.length - 1]) {
          const closed = (row === 0) === (sealedEnd === 'top');
          for (let col = 0; col < cols - 1; col++) {
            const i = row * cols + col;
            const a = new Vector3().fromBufferAttribute(outside, i),
              b = new Vector3().fromBufferAttribute(outside, i + 1);
            const c = new Vector3().fromBufferAttribute(inside, i),
              d = new Vector3().fromBufferAttribute(inside, i + 1);
            if (closed) {
              triangle(a, b, new Vector3(0, a.y, 0), [
                uv(col, row),
                uv(col + 1, row),
                uv(col, row),
              ]);
            } else {
              if (row === 0) {
                // Close the thin top rim continuously, preserving its UVs and buffer topology.
                const center = new Vector3(0, a.y, 0);
                c.lerp(center, progress);
                d.lerp(center, progress);
              }
              triangle(a, c, b, [uv(col, row), uv(col, row), uv(col + 1, row)]);
              triangle(b, c, d, [uv(col + 1, row), uv(col, row), uv(col + 1, row)]);
            }
          }
        }
      } else if (face.id === 'back') {
        for (let row = 0; row < rows.length - 1; row++) {
          finEdge(sealWidthMm, rows[row]!, sealWidthMm, rows[row + 1]!);
        }
        for (const y of [0, height]) {
          for (let col = 0; col < cols - 1; col++) {
            finEdge((sealWidthMm * col) / (cols - 1), y, (sealWidthMm * (col + 1)) / (cols - 1), y);
          }
        }
      }
      writeAttribute(face.rim, 'position', rimPositions, 3);
      writeAttribute(face.rim, 'uv', rimUvs, 2);
      face.rim.computeVertexNormals();
      for (const geometry of [face.outside, face.inside, face.rim]) {
        if (!geometry.getAttribute('position')) {
          continue;
        }
        geometry.getAttribute('position').needsUpdate = true;
        geometry.getAttribute('normal').needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
    }
    lastProgress = progress;
  };
  update(1);
  records.forEach(({ face }) => bounds.union(face.outside.boundingBox!));
  return {
    faces: records.map(({ face }) => face),
    panels,
    bounds,
    sealWidthMm,
    endSealMm,
    sealedEnd,
    thicknessMm,
    update,
    dispose() {
      records.forEach(({ face }) =>
        [face.outside, face.inside, face.rim].forEach((g) => g.dispose()),
      );
    },
  };
}
export type StickPackParametricGeometry = ReturnType<typeof createStickPackParametricGeometry>;
