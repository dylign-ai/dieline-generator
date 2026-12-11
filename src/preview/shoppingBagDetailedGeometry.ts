import {
  Box3,
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  ShapeUtils,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { PouchAnimationMode } from '../types';
import {
  buildShoppingBagGeometry,
  SHOPPING_BAG_BOTTOM_FLAP_MM,
  SHOPPING_BAG_HANDLE_HOLE_RADIUS_MM,
  SHOPPING_BAG_HANDLE_HOLE_Y_MM,
  resolveShoppingBagBoardThicknessMm,
  shoppingBagHandleHalfSpacingMm,
  type ShoppingBagToolPiece,
} from '../utils/shoppingBagDielineData';
type ShoppingBagTexturePanelId = 'front' | 'back' | 'leftGusset' | 'rightGusset' | 'frontBottom';

export interface ShoppingBagDetailedFace {
  id: string;
  pieceId: string;
  texturePanel: ShoppingBagTexturePanelId;
  backgroundOnly: boolean;
  visible: boolean;
  textureSizeMm: { width: number; height: number };
  outside: BufferGeometry;
  inside: BufferGeometry;
  edges: BufferGeometry;
}

export function resolveShoppingBagFoldProgress(mode: PouchAnimationMode): number {
  return mode === 'flat' ? 0 : 1;
}

interface SurfaceBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
}
const builder = (): SurfaceBuilder => ({ positions: [], normals: [], uvs: [] });

function triangle(
  target: SurfaceBuilder,
  points: readonly Vector3[],
  uvs: readonly Vector2[],
  normal: Vector3,
  normals?: readonly Vector3[],
) {
  const cross = points[1]!.clone().sub(points[0]!).cross(points[2]!.clone().sub(points[0]!));
  if (cross.lengthSq() < 1e-16) {
    return;
  }
  const order = cross.dot(normal) >= 0 ? [0, 1, 2] : [0, 2, 1];
  for (const i of order) {
    target.positions.push(...points[i]!.toArray());
    target.normals.push(...(normals?.[i] ?? normal).toArray());
    target.uvs.push(...uvs[i]!.toArray());
  }
}

function quad(
  target: SurfaceBuilder,
  points: readonly Vector3[],
  uvs: readonly Vector2[],
  normal: Vector3,
  normals?: readonly Vector3[],
) {
  triangle(target, points.slice(0, 3), uvs.slice(0, 3), normal, normals?.slice(0, 3));
  triangle(
    target,
    [points[0]!, points[2]!, points[3]!],
    [uvs[0]!, uvs[2]!, uvs[3]!],
    normal,
    normals ? [normals[0]!, normals[2]!, normals[3]!] : undefined,
  );
}

function geometry(data: SurfaceBuilder): BufferGeometry {
  const result = new BufferGeometry();
  result.setAttribute('position', new Float32BufferAttribute(data.positions, 3));
  result.setAttribute('normal', new Float32BufferAttribute(data.normals, 3));
  result.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2));
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/** Integrate a developed paper strip. Creases become circular bends with continuous artwork. */
function perimeter(length: number, depth: number, thickness: number, progress: number) {
  const halfBend = Math.min(Math.max(thickness * 1.5, 0.6), length / 12, depth / 12);
  const hinges = [length, length + depth, 2 * length + depth];
  const stations: number[] = [];
  for (const hinge of hinges) {
    for (let i = 0; i <= 12; i++) {
      stations.push(hinge - halfBend + (2 * halfBend * i) / 12);
    }
  }
  const angleAt = (s: number) =>
    (hinges.reduce(
      (angle, hinge) => angle + Math.min(1, Math.max(0, (s - hinge + halfBend) / (2 * halfBend))),
      0,
    ) *
      progress *
      Math.PI) /
    2;
  const sample = (s: number, y: number) => {
    const cuts = [0, ...hinges.flatMap((h) => [h - halfBend, h + halfBend]), s]
      .filter((x) => x >= 0 && x <= s)
      .sort((a, b) => a - b);
    const position = new Vector3(-length / 2, -y, depth / 2);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1]!,
        b = cuts[i]!;
      const from = angleAt(a),
        to = angleAt(b),
        delta = to - from;
      if (Math.abs(delta) < 1e-10) {
        position.x += (b - a) * Math.cos(from);
        position.z -= (b - a) * Math.sin(from);
      } else {
        const radius = (b - a) / delta;
        position.x += radius * (Math.sin(to) - Math.sin(from));
        position.z += radius * (Math.cos(to) - Math.cos(from));
      }
    }
    const angle = angleAt(s);
    return { position, normal: new Vector3(Math.sin(angle), 0, Math.cos(angle)) };
  };
  return { sample, stations };
}

/** These knife pieces contain only absolute M/L commands. */
function contour(piece: ShoppingBagToolPiece): Vector2[] {
  const values = (piece.d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const result: Vector2[] = [];
  for (let i = 0; i < values.length; i += 2) {
    const point = new Vector2(values[i], values[i + 1]);
    if (!result.at(-1)?.equals(point)) {
      result.push(point);
    }
  }
  return result;
}

function splitPolygons(
  polygons: Vector2[][],
  axis: 'x' | 'y',
  cuts: readonly number[],
): Vector2[][] {
  for (const cut of cuts) {
    polygons = polygons.flatMap((polygon) => {
      if (
        !polygon.some((p) => p[axis] < cut - 1e-8) ||
        !polygon.some((p) => p[axis] > cut + 1e-8)
      ) {
        return [polygon];
      }
      return [-1, 1]
        .map((sign) => {
          const result: Vector2[] = [];
          for (let i = 0; i < polygon.length; i++) {
            const a = polygon[i]!,
              b = polygon[(i + 1) % polygon.length]!;
            const da = (a[axis] - cut) * sign,
              db = (b[axis] - cut) * sign;
            if (da >= -1e-8) {
              result.push(a);
            }
            if ((da < -1e-8 && db > 1e-8) || (da > 1e-8 && db < -1e-8)) {
              result.push(a.clone().lerp(b, da / (da - db)));
            }
          }
          return result;
        })
        .filter((p) => p.length >= 3 && Math.abs(ShapeUtils.area(p)) > 1e-10);
    });
  }
  return polygons;
}

function makeFace(
  piece: ShoppingBagToolPiece,
  id: string,
  texturePanel: ShoppingBagTexturePanelId,
  polygons: Vector2[][],
  holes: Vector2[][],
  sample: (s: number, y: number) => { position: Vector3; normal: Vector3 },
  thickness: number,
  edgeAllowed: (a: Vector2, b: Vector2) => boolean,
  textureBounds = piece.bounds,
  backgroundOnly = false,
  closeSeam = false,
): ShoppingBagDetailedFace {
  const outside = builder(),
    inside = builder(),
    edges = builder();
  const uv = (point: Vector2) =>
    new Vector2(
      (point.x - textureBounds.minX) / (textureBounds.maxX - textureBounds.minX),
      1 - (point.y - textureBounds.minY) / (textureBounds.maxY - textureBounds.minY),
    );
  for (const polygon of polygons) {
    const ownHoles = holes.filter((hole) =>
      hole.every((v) => v.x > polygon[0]!.x && v.x < polygon[1]!.x),
    );
    const indices = ShapeUtils.triangulateShape(polygon, ownHoles);
    const points = [...polygon, ...ownHoles.flat()];
    for (const ids of indices) {
      const samples = ids.map((i) => sample(points[i]!.x, points[i]!.y));
      const uvs = ids.map((i) => uv(points[i]!));
      for (const [target, sign] of [
        [outside, 1],
        [inside, -1],
      ] as const) {
        const normals = samples.map((v) => v.normal.clone().multiplyScalar(sign));
        const positions = samples.map((v) =>
          v.position.clone().addScaledVector(v.normal, (sign * thickness) / 2),
        );
        triangle(target, positions, uvs, normals[0]!, normals);
      }
    }
    for (const loop of [polygon, ...ownHoles]) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i]!,
          b = loop[(i + 1) % loop.length]!;
        if (loop === polygon && !edgeAllowed(a, b)) {
          continue;
        }
        const sa = sample(a.x, a.y),
          sb = sample(b.x, b.y);
        const points = [
          sa.position.clone().addScaledVector(sa.normal, thickness / 2),
          sb.position.clone().addScaledVector(sb.normal, thickness / 2),
          sb.position.clone().addScaledVector(sb.normal, -thickness / 2),
          sa.position.clone().addScaledVector(sa.normal, -thickness / 2),
        ];
        const normal = points[1]!
          .clone()
          .sub(points[0]!)
          .cross(points[2]!.clone().sub(points[0]!))
          .normalize();
        const uvs = [new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1)];
        quad(edges, points, uvs, normal);
      }
    }
  }
  if (closeSeam) {
    // The knife's last side is shortened by the glue allowance. Rounded body
    // creases add a small offset too, so the two terminal shells need an actual
    // paper bridge; exposed cut-edge quads alone leave the background visible.
    const corners = [
      sample(piece.bounds.maxX, piece.bounds.minY),
      sample(0, piece.bounds.minY),
      sample(0, piece.bounds.maxY),
      sample(piece.bounds.maxX, piece.bounds.maxY),
    ];
    const shellPoints = (sign: number) =>
      corners.map((c) => c.position.clone().addScaledVector(c.normal, (sign * thickness) / 2));
    const outer = shellPoints(1),
      inner = shellPoints(-1);
    // Carry the last printed edge across the glue join, retaining that face's
    // material, highlight identity and artwork orientation.
    const uvs = [new Vector2(1, 1), new Vector2(1, 1), new Vector2(1, 0), new Vector2(1, 0)];
    for (const [target, points, sign] of [
      [outside, outer, 1],
      [inside, inner, -1],
    ] as const) {
      const normals = corners.map((c) => c.normal.clone().multiplyScalar(sign));
      quad(target, points, uvs, normals[0]!.clone().add(normals[1]!).normalize(), normals);
    }
    const capUvs = [new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1)];
    quad(edges, [outer[0]!, outer[1]!, inner[1]!, inner[0]!], capUvs, new Vector3(0, 1, 0));
    quad(edges, [outer[3]!, outer[2]!, inner[2]!, inner[3]!], capUvs, new Vector3(0, -1, 0));
  }
  return {
    id,
    pieceId: piece.id,
    texturePanel,
    backgroundOnly,
    visible: true,
    textureSizeMm: {
      width: textureBounds.maxX - textureBounds.minX,
      height: textureBounds.maxY - textureBounds.minY,
    },
    outside: geometry(outside),
    inside: geometry(inside),
    edges: geometry(edges),
  };
}

export function createShoppingBagDetailedGeometry(
  length: number,
  depth: number,
  height: number,
  boardThicknessMm?: number,
  foldProgress = 1,
) {
  if ([length, depth, height].some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Shopping bag dimensions must be finite positive millimetres.');
  }
  const thickness = resolveShoppingBagBoardThicknessMm(boardThicknessMm);
  const progress = Number.isFinite(foldProgress) ? Math.min(1, Math.max(0, foldProgress)) : 1;
  const knife = buildShoppingBagGeometry(length, depth, height);
  const strip = perimeter(length, depth, thickness, progress);
  const sampleWall = (s: number, y: number) => strip.sample(s, y - height / 2);
  const faces: ShoppingBagDetailedFace[] = [];
  const handleAnchors: Vector3[][] = [],
    handles: BufferGeometry[] = [];
  const panelIds = ['front', 'rightGusset', 'back', 'leftGusset'] as const;
  for (const [i, piece] of knife.pieces.slice(0, 4).entries()) {
    const { minX, maxX } = piece.bounds;
    const cuts = [minX, ...strip.stations.filter((s) => s > minX && s < maxX), maxX];
    const polygons = cuts
      .slice(1)
      .map((x, index) => [
        new Vector2(cuts[index], 0),
        new Vector2(x, 0),
        new Vector2(x, height),
        new Vector2(cuts[index], height),
      ]);
    const holes: Vector2[][] = [];
    if (i === 0 || i === 2) {
      const anchors = [-1, 1].map(
        (sign) =>
          new Vector2(
            (minX + maxX) / 2 + sign * shoppingBagHandleHalfSpacingMm(length),
            SHOPPING_BAG_HANDLE_HOLE_Y_MM,
          ),
      );
      for (const anchor of anchors) {
        holes.push(
          Array.from({ length: 32 }, (_, n) => {
            const angle = (-n * Math.PI) / 16;
            return anchor
              .clone()
              .add(
                new Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(
                  SHOPPING_BAG_HANDLE_HOLE_RADIUS_MM,
                ),
              );
          }),
        );
      }
      const endpoints = anchors.map((p) => sampleWall(p.x, p.y).position);
      handleAnchors.push(endpoints);
      const midpoint = sampleWall((minX + maxX) / 2, -72);
      const tangent = endpoints[1]!.clone().sub(endpoints[0]!).normalize();
      const outward = midpoint.normal.clone().multiplyScalar(9);
      const curve = new CatmullRomCurve3([
        endpoints[0]!,
        endpoints[0]!
          .clone()
          .add(new Vector3(0, 48, 0))
          .add(outward),
        midpoint.position.clone().addScaledVector(tangent, -30).add(outward),
        midpoint.position.clone().addScaledVector(tangent, 30).add(outward),
        endpoints[1]!
          .clone()
          .add(new Vector3(0, 48, 0))
          .add(outward),
        endpoints[1]!,
      ]);
      handles.push(new TubeGeometry(curve, 64, 1.8, 8, false));
    }
    faces.push(
      makeFace(
        piece,
        `outside-${i + 1}`,
        panelIds[i]!,
        polygons,
        holes,
        sampleWall,
        thickness,
        (a, b) =>
          a.y === b.y || (progress < 1 && a.x === b.x && (a.x === 0 || a.x === knife.bounds.maxX)),
        piece.bounds,
        false,
        progress === 1 && i === 3,
      ),
    );
  }
  const bottom = knife.pieces.find((piece) => piece.id === 'frontBottom')!;
  const bottomAngle = (Math.max(0, Math.min(1, (progress - 0.4) / 0.6)) * Math.PI) / 2;
  const bendLength = Math.max(thickness * 2, 0.6);
  const sampleBottom = (s: number, y: number) => {
    const wall = sampleWall(s, height),
      distance = y - height;
    const angle = Math.min(1, distance / bendLength) * bottomAngle;
    const tail = Math.max(0, distance - bendLength);
    const down =
      bottomAngle > 1e-8
        ? (bendLength / bottomAngle) * Math.sin(angle) + tail * Math.cos(bottomAngle)
        : distance;
    const inward =
      bottomAngle > 1e-8
        ? (bendLength / bottomAngle) * (1 - Math.cos(angle)) + tail * Math.sin(bottomAngle)
        : 0;
    return {
      position: wall.position
        .clone()
        .add(new Vector3(0, -down, 0))
        .addScaledVector(wall.normal, -inward),
      normal: wall.normal
        .clone()
        .multiplyScalar(Math.cos(angle))
        .add(new Vector3(0, -Math.sin(angle), 0)),
    };
  };
  for (const [pieceId, id] of [
    ['frontBottom', 'outside-7'],
    ['frontBottomL', 'outside-5'],
    ['frontBottomR', 'outside-6'],
  ] as const) {
    const piece = knife.pieces.find((p) => p.id === pieceId)!;
    const polygons = splitPolygons(
      splitPolygons([contour(piece)], 'x', strip.stations),
      'y',
      Array.from({ length: 8 }, (_, i) => height + (bendLength * (i + 1)) / 8),
    );
    faces.push(
      makeFace(
        piece,
        id,
        'frontBottom',
        polygons,
        [],
        sampleBottom,
        thickness,
        (a, b) =>
          (a.y === height + SHOPPING_BAG_BOTTOM_FLAP_MM && b.y === a.y) ||
          (a.x === b.x && (a.x === bottom.bounds.minX || a.x === bottom.bounds.maxX)),
        bottom.bounds,
        pieceId !== 'frontBottom',
      ),
    );
  }
  // The knife exposes the printable bottom flap. A separate overlapping support
  // closes the remaining base, preserving the original bag's outside-8 identity.
  const supportPiece: ShoppingBagToolPiece = {
    ...bottom,
    id: 'bottomSupport',
    bounds: { minX: 0, minY: 0, maxX: length, maxY: depth },
  };
  const support = makeFace(
    supportPiece,
    'outside-8',
    'frontBottom',
    [
      [
        new Vector2(0, 0),
        new Vector2(length, 0),
        new Vector2(length, depth),
        new Vector2(0, depth),
      ],
    ],
    [],
    (x, y) => ({
      position: new Vector3(x - length / 2, -height / 2 + thickness * 2, depth / 2 - y),
      normal: new Vector3(0, -1, 0),
    }),
    thickness,
    () => true,
    supportPiece.bounds,
    true,
  );
  support.visible = progress === 1;
  faces.push(support);
  const bounds = new Box3();
  for (const face of faces) {
    if (face.visible) {
      bounds.union(face.outside.boundingBox!);
      bounds.union(face.inside.boundingBox!);
    }
  }
  handles.forEach((handle) => {
    handle.computeBoundingBox();
    bounds.union(handle.boundingBox!);
  });
  return {
    faces,
    handles,
    handleAnchors,
    bounds,
    progress,
    thicknessMm: thickness,
    dispose() {
      faces.forEach((face) => {
        face.outside.dispose();
        face.inside.dispose();
        face.edges.dispose();
      });
      handles.forEach((handle) => handle.dispose());
    },
  };
}

export type ShoppingBagDetailedGeometry = ReturnType<typeof createShoppingBagDetailedGeometry>;
