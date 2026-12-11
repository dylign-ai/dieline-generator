import { BufferGeometry, MathUtils, Vector3 } from 'three';
import { ZIPPER_BAND_HEIGHT_MM } from '../../utils/zipperHalfSpan';
import {
  createParametricPouchGrid,
  writeParametricPouchAttribute,
  type ParametricPouchFace,
  type ParametricPouchZipper,
} from './pouchParametricGeometry';

/** Shape the filled body with a smooth rise and a shorter taper below its deepest row. */
export function getFilledPouchDepthFactor(
  y: number,
  height: number,
  top: number,
  bottom: number,
  bottomFactor = 0,
): number {
  // Leave room to taper on short pouches whose end seals occupy much of the height.
  const peak = Math.min((height * 2) / 3, bottom - (bottom - top) * 0.2);
  const rise = MathUtils.smoothstep(y, top, peak);
  const fall = MathUtils.smoothstep(y, peak, bottom);
  return rise * MathUtils.lerp(1, bottomFactor, fall);
}

/** Preserve developed film width while forming a rounded or angular section. */
export function createPouchFilmSection(
  length: number,
  bulge: number,
  profile: (u: number) => number = (u) => Math.sin(u * Math.PI) ** 2,
) {
  const samples = 128;
  const arc = [0];
  let previousX = -0.5,
    previousZ = 0;
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const x = t - 0.5,
      z = bulge * profile(t);
    arc.push(arc[i - 1]! + Math.sqrt((x - previousX) ** 2 + (z - previousZ) ** 2));
    previousX = x;
    previousZ = z;
  }
  const total = arc.at(-1)!;
  const scale = length / total;
  return {
    halfWidth: scale / 2,
    depth: bulge * scale,
    sample(distance: number) {
      const target = MathUtils.clamp(distance / length, 0, 1) * total;
      let lo = 0,
        hi = samples;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (arc[mid]! < target) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const t = (lo + (target - arc[lo]!) / (arc[hi]! - arc[lo]!)) / samples;
      return new Vector3((t - 0.5) * scale, 0, bulge * profile(t) * scale);
    },
  };
}

export function createParametricPouchZipperGrid(
  width: number,
  height: number,
  seal: number,
  center: number,
  type: ParametricPouchZipper['type'],
  filmColumns: readonly number[],
  filmRows: readonly number[],
) {
  const band = Math.min(ZIPPER_BAND_HEIGHT_MM, height * 0.8);
  const topMm = MathUtils.clamp(center - band / 2, 0, height - band);
  const bottomMm = topMm + band;
  const columns = filmColumns.filter((u) => u >= seal / width && u <= 1 - seal / width);
  const rows = [
    ...new Set([
      ...filmRows.filter((y) => y > topMm && y < bottomMm),
      ...Array.from({ length: 49 }, (_, i) => topMm + (band * i) / 48),
    ]),
  ].sort((a, b) => a - b);
  const make = () =>
    createParametricPouchGrid(columns.length, rows.length, (col, row) => [
      columns[col]!,
      1 - rows[row]! / height,
    ]);
  const zipper: ParametricPouchZipper = { front: make(), back: make(), topMm, bottomMm, type };
  let samples: Array<{ index: number; lift: number }> | null = null;
  return {
    zipper,
    columns,
    rows,
    update(faces: readonly ParametricPouchFace[], xs: readonly number[], ys: readonly number[]) {
      samples ??= rows.flatMap((y) =>
        columns.map((u) => {
          const t = (y - topMm) / band;
          const across = (u * width - seal) / (width - 2 * seal);
          const ridge =
            0.14 * Math.exp(-(((t - 0.32) / 0.065) ** 2)) +
            0.24 * Math.exp(-(((t - 0.66) / 0.1) ** 2));
          const edge =
            MathUtils.smoothstep(across, 0, 0.08) * MathUtils.smoothstep(1 - across, 0, 0.08);
          return { index: ys.indexOf(y) * xs.length + xs.indexOf(u), lift: 0.12 + ridge * edge };
        }),
      );
      for (const side of ['front', 'back'] as const) {
        const geometry = zipper[side];
        const positions = geometry.getAttribute('position');
        const film = faces.find((face) => face.id === side)!.outside;
        const source = film.getAttribute('position'),
          normals = film.getAttribute('normal');
        const p = new Vector3(),
          normal = new Vector3();
        samples.forEach(({ index, lift }, i) => {
          p.fromBufferAttribute(source, index);
          normal.fromBufferAttribute(normals, index);
          // Preserve the production Y band while following the exact formed film vertices.
          normal.y = 0;
          p.addScaledVector(normal.normalize(), lift);
          positions.setXYZ(i, p.x, p.y, p.z);
        });
        positions.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
    },
  };
}

type SurfaceRowMapping = (u: number, rowMm: number) => number;

function surfaceGridUv(
  xs: readonly number[],
  ys: readonly number[],
  height: number,
  mapRow?: SurfaceRowMapping,
) {
  return (col: number, row: number): [number, number] => {
    const u = xs[col]!,
      y = ys[row]!;
    return [u, 1 - (mapRow?.(u, y) ?? y) / height];
  };
}

export function createParametricPouchSurface(
  id: ParametricPouchFace['id'],
  texturePanel: ParametricPouchFace['texturePanel'],
  xs: readonly number[],
  ys: readonly number[],
  height: number,
  mapRow?: SurfaceRowMapping,
): ParametricPouchFace {
  const cols = xs.length,
    rows = ys.length;
  const uv = surfaceGridUv(xs, ys, height, mapRow);
  const outside = createParametricPouchGrid(cols, rows, uv);
  const inside = createParametricPouchGrid(cols, rows, uv);
  const index = inside.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
  return {
    id,
    texturePanel,
    outside,
    inside,
    rim: new BufferGeometry(),
  };
}
export function updateParametricPouchSurface(
  face: ParametricPouchFace,
  xs: readonly number[],
  ys: readonly number[],
  height: number,
  thicknessMm: number,
  point: (u: number, y: number) => Vector3,
  fitInside?: (position: Vector3, sourceY: number, u: number) => void,
  mapRow?: SurfaceRowMapping,
  rimEdges: 'all' | 'sides' = 'all',
): void {
  const cols = xs.length,
    rows = ys.length;
  const uv = surfaceGridUv(xs, ys, height, mapRow);
  const positions = face.outside.getAttribute('position'),
    normals = face.outside.getAttribute('normal');
  const inside = face.inside.getAttribute('position'),
    innerNormals = face.inside.getAttribute('normal');
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const u = xs[col]!,
        y = mapRow?.(u, ys[row]!) ?? ys[row]!,
        i = row * cols + col;
      const across = point(Math.min(1, u + 1e-4), y).sub(point(Math.max(0, u - 1e-4), y));
      const down = point(u, Math.min(height, y + height * 1e-4)).sub(
        point(u, Math.max(0, y - height * 1e-4)),
      );
      const normal = down.cross(across).normalize();
      if (normal.lengthSq() < 1e-12) {
        normal.copy(
          face.id === 'gusset'
            ? new Vector3(0, -1, 0)
            : new Vector3(0, 0, face.id === 'back' ? -1 : 1),
        );
      }
      const p = point(u, y);
      positions.setXYZ(i, p.x, p.y, p.z);
      normals.setXYZ(i, normal.x, normal.y, normal.z);
      p.addScaledVector(normal, -thicknessMm);
      fitInside?.(p, y, u);
      inside.setXYZ(i, p.x, p.y, p.z);
      innerNormals.setXYZ(i, -normal.x, -normal.y, -normal.z);
    }
  }
  const rimPositions: number[] = [],
    rimUvs: number[] = [];
  const edge = (a: number, b: number) => {
    const outerA = new Vector3().fromBufferAttribute(positions, a),
      outerB = new Vector3().fromBufferAttribute(positions, b);
    const innerA = new Vector3().fromBufferAttribute(inside, a),
      innerB = new Vector3().fromBufferAttribute(inside, b);
    for (const [p, source] of [
      [outerA, a],
      [innerA, a],
      [outerB, b],
      [outerB, b],
      [innerA, a],
      [innerB, b],
    ] as const) {
      rimPositions.push(...p.toArray());
      rimUvs.push(...uv(source % cols, Math.floor(source / cols)));
    }
  };
  if (rimEdges === 'all') {
    for (let col = 0; col < cols - 1; col++) {
      edge(col, col + 1);
      edge((rows - 1) * cols + col, (rows - 1) * cols + col + 1);
    }
  }
  for (let row = 0; row < rows - 1; row++) {
    edge(row * cols, (row + 1) * cols);
    edge(row * cols + cols - 1, (row + 1) * cols + cols - 1);
  }
  writeParametricPouchAttribute(face.rim, 'position', rimPositions, 3);
  writeParametricPouchAttribute(face.rim, 'uv', rimUvs, 2);
  face.rim.computeVertexNormals();
  for (const geometry of [face.outside, face.inside, face.rim]) {
    geometry.getAttribute('position').needsUpdate = true;
    geometry.getAttribute('normal').needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
}
