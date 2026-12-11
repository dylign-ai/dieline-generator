import { Box3, Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { PouchRenderProductConfig } from '../../types';
import { normalizeSealWidthMm } from '../../constants/productOptions';
import { getDielinePanels } from '../../utils/dielineLayout';
import { LINER_SEAL_DISTANCE_ATTRIBUTE } from './pouchParametricGeometry';
import {
  createParametricPouchSurface,
  createParametricPouchZipperGrid,
  createPouchFilmSection,
  updateParametricPouchSurface,
} from './pouchParametricSurface';

type Product = Pick<
  PouchRenderProductConfig,
  'width' | 'height' | 'gusset' | 'sealType' | 'addOns'
> & {
  sealMarginMm?: number | undefined;
  addOnConfigs: Pick<PouchRenderProductConfig['addOnConfigs'], 'zipper'>;
};

function sectionAtDepth(length: number, depth: number, profile: (u: number) => number) {
  const target = MathUtils.clamp(depth, 0, length * 0.4);
  let bulge = target / length;
  let section = createPouchFilmSection(length, bulge, profile);
  for (let i = 0; i < 20 && Math.abs(section.depth - target) > length * 1e-8; i++) {
    bulge *= target / Math.max(section.depth, 1e-12);
    section = createPouchFilmSection(length, bulge, profile);
  }
  return section;
}

/** Give the printed area a constant depth scale and ease it into the bonded edge. */
function formedPrintDepth(fraction: number, edgeDepth: number, preferredSlope: number) {
  const transition = 0.76;
  const slope = Math.min(preferredSlope, (3 * edgeDepth) / (1 + 2 * transition));
  if (fraction <= transition) {
    return fraction * slope;
  }
  const depth = slope * transition;
  const t = (fraction - transition) / (1 - transition);
  return (
    MathUtils.lerp(depth, edgeDepth, t * t * (3 - 2 * t)) +
    slope * (1 - transition) * t * (1 - t) ** 2
  );
}

function gridInterval(samples: readonly number[], value: number) {
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (samples[middle]! <= value) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

/** Locate a point on the rendered film by its original dieline coordinates. */
function sampleFilmAt(
  positions: ReturnType<BufferGeometry['getAttribute']>,
  xs: readonly number[],
  ys: readonly number[],
  u: number,
  y: number,
) {
  const col = gridInterval(xs, u);
  const row = gridInterval(ys, y);
  const across = MathUtils.inverseLerp(xs[col]!, xs[col + 1]!, u);
  const down = MathUtils.inverseLerp(ys[row]!, ys[row + 1]!, y);
  const topLeft = row * xs.length + col;
  const topRight = topLeft + 1;
  const bottomLeft = topLeft + xs.length;
  const upperTriangle = across + down <= 1;
  const corner = upperTriangle ? topLeft : bottomLeft + 1;
  const acrossWeight = upperTriangle ? across : 1 - down;
  const downWeight = upperTriangle ? down : 1 - across;
  const component = (axis: number) =>
    positions.getComponent(corner, axis) * (1 - acrossWeight - downWeight) +
    positions.getComponent(topRight, axis) * acrossWeight +
    positions.getComponent(bottomLeft, axis) * downWeight;
  return new Vector3(component(0), component(1), component(2));
}

/** Keep the gusset liner inside the triangulated front and back films. */
function containGussetLiner(
  positions: ReturnType<BufferGeometry['getAttribute']>,
  columns: number,
  rows: number,
  position: Vector3,
  thickness: number,
  depthClearance: number,
) {
  const sign = position.z < 0 ? -1 : 1;
  const edgeClearance = thickness * 0.01;
  const y = Math.max(positions.getY((rows - 1) * columns) + edgeClearance, position.y);
  let top = 0;
  let bottom = rows - 1;
  while (bottom - top > 1) {
    const row = (top + bottom) >> 1;
    if (positions.getY(row * columns) > y) {
      top = row;
    } else {
      bottom = row;
    }
  }
  const topIndex = top * columns;
  const bottomIndex = bottom * columns;
  const betweenRows = MathUtils.clamp(
    MathUtils.inverseLerp(positions.getY(topIndex), positions.getY(bottomIndex), y),
    0,
    1,
  );
  // A horizontal slice crosses a vertical edge, then the diagonal edge of each grid cell.
  const atEdge = (edge: number, component: number) => {
    const col = edge >> 1;
    return MathUtils.lerp(
      positions.getComponent(topIndex + col + (edge % 2), component),
      positions.getComponent(bottomIndex + col, component),
      betweenRows,
    );
  };
  let left = 0;
  let right = (columns - 1) * 2;
  // The back film mirrors the front in X and Z.
  const x = MathUtils.clamp(
    sign * position.x,
    atEdge(left, 0) + edgeClearance,
    atEdge(right, 0) - edgeClearance,
  );
  while (right - left > 1) {
    const edge = (left + right) >> 1;
    if (atEdge(edge, 0) < x) {
      left = edge;
    } else {
      right = edge;
    }
  }
  const betweenEdges = MathUtils.clamp(
    MathUtils.inverseLerp(atEdge(left, 0), atEdge(right, 0), x),
    0,
    1,
  );
  const depth = MathUtils.lerp(atEdge(left, 2), atEdge(right, 2), betweenEdges);
  // The gusset and face use different diagonals between vertices in the seal band.
  const limit = Math.max(depth * 0.4, depth - depthClearance);
  position.set(sign * x, y, MathUtils.clamp(position.z, -limit, limit));
}

/** Front and back panels bond to the gusset along their bottom seal bands. */
export function createStandUpPouchParametricGeometry(
  product: Product,
  { designerProfile = false } = {},
) {
  const { width, height, gusset } = product;
  if ([width, height, gusset].some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Stand-up pouch dimensions must be finite positive millimetres.');
  }
  const sealType = product.sealType ?? 'uBottom';
  const isKSeal = sealType === 'kBottom';
  const isPlow = sealType === 'plowBottom';
  const sealWidthMm = normalizeSealWidthMm(product.sealMarginMm ?? 6);
  const seal = Math.min(sealWidthMm, width / 4, height / 4, gusset / 2);
  const thicknessMm = Math.min(0.1, width / 100, height / 100, gusset / 100);
  const bodyWidth = width - 2 * seal;
  const halfGusset = gusset / 2;
  // Bound only the formed reference for dimension combinations that cannot physically unfold.
  const bottomSeal = isPlow ? 0 : seal;
  const halfFold = Math.min(halfGusset, height * 0.45, bodyWidth * 0.4 + bottomSeal);
  const baseDepth = Math.max(thicknessMm * 2, halfFold - bottomSeal);
  const roundedBaseSpread = 0.52 * MathUtils.smootherstep(bodyWidth / (2 * halfFold), 1, 2);
  // The angled guide ends at the trim edge when the gusset is wider than the panel.
  const angledRun = Math.min(halfGusset, width - seal);
  const unsealedWidth = Math.max(0, bodyWidth - 2 * angledRun);
  const plowBend = isPlow ? Math.min(halfFold * 0.18, bodyWidth * 0.04, unsealedWidth / 6) : 0;
  const plowRoundness = MathUtils.smoothstep(unsealedWidth, 0, halfFold * 0.8);
  const plowTurnIn = Math.min(plowBend * 0.65, seal * 0.6);
  const plowCornerBend = plowBend * 2.5;
  const plowShoulderHeight = Math.min(halfFold + 2 * plowBend, height * 0.45);
  const freeFold = halfFold - bottomSeal;
  // The sealed skirt leaves room for a shallow outward bulge above the standing plane.
  const formedFoldOffset = isPlow
    ? halfFold * 0.07
    : isKSeal
      ? -Math.min(bottomSeal * 0.8, freeFold * 0.16)
      : -Math.min(bottomSeal * 0.8, 3, halfFold * 0.08, freeFold);
  const sealDepthAt = (u: number) => {
    const fromSide = Math.max(0, Math.min(width * u, width * (1 - u)) - seal);
    if (sealType === 'uBottom') {
      // The guide's quadratic ends at the side seals and touches the bottom band at its center.
      return bottomSeal + (halfGusset - bottomSeal) * (1 - (2 * fromSide) / bodyWidth) ** 2;
    }
    return Math.max(bottomSeal, halfGusset * (1 - fromSide / angledRun));
  };
  const formedRise = (distance: number) =>
    distance <= bottomSeal
      ? distance
      : MathUtils.lerp(
          bottomSeal,
          halfFold,
          MathUtils.inverseLerp(bottomSeal, halfGusset, distance),
        );
  const mapGussetRow = (u: number, rowMm: number) => {
    const sealDepth = sealDepthAt(u);
    const t = Math.min(rowMm, gusset - rowMm) / halfGusset;
    // Put a mesh edge along the seal boundary and preserve the gusset's original texture space.
    const distance =
      t <= 0.5
        ? MathUtils.lerp(0, sealDepth, 2 * t)
        : MathUtils.lerp(sealDepth, halfGusset, 2 * t - 1);
    return rowMm <= halfGusset ? distance : gusset - distance;
  };
  const panels = getDielinePanels({ productType: 'Stand-up Pouch', width, height, gusset });
  const widthSegments = 72;
  const columns = Array.from({ length: widthSegments + 1 }, (_, i) => i / widthSegments);
  const addSealColumns = (u: number) => {
    for (const column of [u, 1 - u]) {
      if (columns.every((existing) => Math.abs(existing - column) > 1e-7)) {
        columns.push(column);
      }
    }
  };
  addSealColumns(seal / width);
  if (sealType !== 'uBottom') {
    const sealRun = angledRun * (1 - bottomSeal / halfGusset);
    addSealColumns(Math.min(0.5, (seal + sealRun) / width));
    // A wide panel with a shallow gusset still needs enough samples across each corner.
    const cornerRun = Math.min(halfGusset, bodyWidth / 2);
    const cornerSegments = 8;
    if (cornerRun / cornerSegments < width / widthSegments) {
      for (let i = 1; i <= cornerSegments; i++) {
        addSealColumns((seal + (cornerRun * i) / cornerSegments) / width);
      }
    }
  }
  const xs = columns.sort((a, b) => a - b);
  const straightSideStart = height * 0.6;
  const straightSideEase = height * 0.18;
  const straightSideEaseStart = straightSideStart - straightSideEase;
  const filmRows = [
    ...Array.from({ length: 33 }, (_, i) => (height * i) / 32),
    seal,
    height - bottomSeal,
    height - halfFold,
  ];
  const addFilmRow = (row: number) => {
    if (filmRows.every((existing) => Math.abs(existing - row) > height * 1e-6)) {
      filmRows.push(row);
    }
  };
  const addFilmRows = (length: number, segments: number) => {
    for (let i = 1; i < segments; i++) {
      addFilmRow(height - (length * i) / segments);
    }
  };
  // Resolve the diagonal press line and the short continuous bend in the film grid.
  addFilmRows(halfFold, isKSeal ? MathUtils.clamp(Math.ceil((2 * halfFold) / seal), 12, 36) : 12);
  if (plowBend > 0) {
    addFilmRows(plowCornerBend, 16);
  }
  if (designerProfile) {
    const easeSegments = 8;
    for (let i = 0; i <= easeSegments; i++) {
      addFilmRow(MathUtils.lerp(straightSideEaseStart, straightSideStart, i / easeSegments));
    }
  }
  const zipperType = product.addOns.includes('powder_proof_zipper')
    ? 'powder_proof_zipper'
    : product.addOns.includes('standard_zipper')
      ? 'standard_zipper'
      : null;
  const zipperY = Number.isFinite(product.addOnConfigs.zipper.y)
    ? product.addOnConfigs.zipper.y
    : 30;
  const zipperGrid = zipperType
    ? createParametricPouchZipperGrid(width, height, seal, zipperY, zipperType, xs, filmRows)
    : undefined;
  const zipper = zipperGrid?.zipper;
  const neckBottom = zipper?.bottomMm ?? 0;
  const neckLength = Math.max(10, gusset * 0.35);
  const neckEnd = neckBottom + neckLength;
  const filledTaperStart = MathUtils.clamp(zipper?.topMm ?? seal, seal, height / 3);
  const filledNeckLength = Math.min(neckLength, height * 0.12);
  const filledBodyRun = height - filledTaperStart - filledNeckLength / 2;
  const ys = [...new Set([...filmRows, ...(zipperGrid?.rows ?? [])])].sort((a, b) => a - b);
  const gussetRows = Array.from({ length: 65 }, (_, i) => (gusset * i) / 64);
  const front = createParametricPouchSurface('front', 'front', xs, ys, height);
  const back = createParametricPouchSurface('back', 'back', xs, ys, height);
  const bottom = createParametricPouchSurface(
    'gusset',
    'gusset',
    xs,
    gussetRows,
    gusset,
    mapGussetRow,
  );
  const faces = [front, back, bottom];
  const setLinerSealDistance = (
    geometry: BufferGeometry,
    rows: readonly number[],
    distance: (u: number, y: number) => number,
  ) => {
    geometry.setAttribute(
      LINER_SEAL_DISTANCE_ATTRIBUTE,
      new Float32BufferAttribute(
        rows.flatMap((y) => xs.map((u) => distance(u, y))),
        1,
      ),
    );
  };
  // Allow for the film thickness and the independent triangulation at the shared seam.
  const wallLinerOverlap = Math.max(8 * thicknessMm, halfFold / 64);
  for (const face of [front, back]) {
    setLinerSealDistance(
      face.inside,
      ys,
      (u, y) => height - y - formedRise(sealDepthAt(u)) - wallLinerOverlap,
    );
  }
  setLinerSealDistance(bottom.inside, gussetRows, (u, row) => {
    const y = mapGussetRow(u, row);
    return Math.min(y, gusset - y) - sealDepthAt(u) - thicknessMm;
  });
  const frontPositions = front.outside.getAttribute('position');
  const backPositions = back.outside.getAttribute('position');
  const insetAt = (distance: number) =>
    thicknessMm *
    (sealType === 'uBottom' ? 1 : 1.65) *
    MathUtils.smoothstep(distance, 0, thicknessMm * 4);
  let lastFill = -1,
    lastOpening = -1;
  const update = (value: number, openingValue = 0) => {
    const fill = Number.isFinite(value) ? MathUtils.clamp(value, 0, 1) : 1;
    const opening = Number.isFinite(openingValue) ? MathUtils.clamp(openingValue, 0, 1) : 0;
    if (fill === lastFill && opening === lastOpening) {
      return;
    }
    const formPrintArea = designerProfile ? MathUtils.smoothstep(fill, 0, 1) : 0;
    const sections = new Map<number, ReturnType<typeof createPouchFilmSection>>();
    const getFilmSection = (y: number) => {
      let section = sections.get(y);
      if (!section) {
        const lower = MathUtils.smootherstep(y, height - halfFold, height);
        const shoulderBlend = isPlow
          ? 0.84 * MathUtils.smootherstep(y, height - plowShoulderHeight, height)
          : 0.62 * lower;
        let filledY = y;
        if (designerProfile && y > straightSideEaseStart) {
          // Match slope and curvature at both ends of the transition into the straight wall.
          const t = Math.min(1, (y - straightSideEaseStart) / straightSideEase);
          const eased = t + t ** 3 * (1 - t) * (4 - 3 * t);
          filledY = straightSideEaseStart + straightSideEase * eased;
        }
        const fromNeck = Math.max(0, filledY - filledTaperStart);
        const neckProgress = Math.min(1, fromNeck / filledNeckLength);
        // Integrate smoothstep at the neck to ease into the body's constant slope.
        const easedRun = filledNeckLength * neckProgress ** 3 * (1 - neckProgress / 2);
        const straightRun = Math.max(0, fromNeck - filledNeckLength);
        const filledDepth = baseDepth * ((easedRun + straightRun) / filledBodyRun);
        const openedNeck = 1 - MathUtils.smoothstep(y, neckBottom, neckEnd);
        const openedBody = baseDepth * (0.94 + 0.08 * Math.sin((Math.PI * y) / height));
        const openedDepth = MathUtils.lerp(
          openedBody * MathUtils.lerp(1, 0.92, openedNeck),
          baseDepth,
          lower,
        );
        const targetDepth = MathUtils.lerp(filledDepth, openedDepth, opening);
        const corner = Math.min(0.45, halfFold / bodyWidth);
        const profile = (u: number) => {
          const round = Math.sin(Math.PI * u) ** 2;
          const fromSide = Math.min(u, 1 - u);
          const shoulder = MathUtils.smootherstep(fromSide, 0, corner);
          // Widen the support under the rounded base, matching the seal and wall to the gusset.
          const blend =
            sealType === 'uBottom' ? roundedBaseSpread * lower * formPrintArea : shoulderBlend;
          return MathUtils.lerp(round, shoulder, blend);
        };
        section = sectionAtDepth(
          bodyWidth,
          MathUtils.lerp(thicknessMm * 0.05, targetDepth, fill),
          profile,
        );
        sections.set(y, section);
      }
      return section;
    };
    // The mid-body section sets the trim span for the whole pose.
    const straightHalfWidth = designerProfile ? getFilmSection(height / 2).halfWidth : undefined;
    const bodyPoint = (side: 'front' | 'back', u: number, y: number) => {
      const fromBottom = height - y;
      const plowFill = plowRoundness * fill;
      const verticalBend = fromBottom < plowBend ? plowFill * (1 - fromBottom / plowBend) ** 3 : 0;
      const section = getFilmSection(y);
      const distance = u * width - seal;
      const onFilm = MathUtils.clamp(distance, 0, bodyWidth);
      const p = section.sample(onFilm);
      if (straightHalfWidth !== undefined) {
        const widthChange = straightHalfWidth - section.halfWidth;
        // Leave the central artwork in place. Widen the transition when compressing the film
        // so adjacent columns cannot cross, even on deep, narrow pouches.
        const transitionStart = Math.min(
          section.halfWidth * 0.65,
          section.halfWidth + 2 * Math.min(0, widthChange),
        );
        const weight =
          transitionStart > 0
            ? MathUtils.smoothstep(Math.abs(p.x), transitionStart, section.halfWidth)
            : Math.abs(p.x) / section.halfWidth;
        p.x += Math.sign(p.x) * widthChange * weight;
      }
      p.x += distance - onFilm;
      if (isKSeal) {
        // Press both layers into the same contour at the inner edge of the skirt and corner seals.
        const distanceFromSeal = Math.abs(fromBottom - formedRise(sealDepthAt(u)));
        const press = 1 - MathUtils.smoothstep(distanceFromSeal, 0, seal * 0.8);
        p.z -= fill * press * Math.min(seal * 0.12, p.z * 0.1);
      }
      if (fromBottom < plowCornerBend) {
        const freeFilm = 1 - MathUtils.smoothstep(sealDepthAt(u), 0, 2 * plowBend);
        // Spread the turn higher at the corners while keeping the same trim position.
        const turnHeight = MathUtils.lerp(plowCornerBend, plowBend * 1.12, freeFilm);
        const turn = Math.max(0, 1 - fromBottom / turnHeight) ** 3;
        p.z -= plowFill * turn * freeFilm * Math.min(plowTurnIn, p.z * 0.5);
      }
      const sign = side === 'front' ? 1 : -1;
      return p.set(
        sign * p.x,
        height / 2 - y - fromBottom * verticalBend * 0.62,
        sign * (thicknessMm + p.z),
      );
    };
    updateParametricPouchSurface(front, xs, ys, height, thicknessMm, (u, y) =>
      bodyPoint('front', u, y),
    );
    updateParametricPouchSurface(back, xs, ys, height, thicknessMm, (u, y) =>
      bodyPoint('back', u, y),
    );
    const printRise = isPlow ? Math.min(halfFold * 0.025, plowBend * 0.4) : bottomSeal;
    const printDepth = Math.max(
      0,
      sampleFilmAt(frontPositions, xs, ys, 0.5, height - printRise).z - thicknessMm,
    );
    const sealDepths = new Map<number, number>();
    updateParametricPouchSurface(
      bottom,
      xs,
      gussetRows,
      gusset,
      thicknessMm,
      (u, y) => {
        const frontHalf = y <= halfGusset;
        const distance = frontHalf ? y : gusset - y;
        const sealDepth = sealDepthAt(u);
        const progress = MathUtils.clamp(
          MathUtils.inverseLerp(sealDepth, halfGusset, distance),
          0,
          1,
        );
        const sealRise = formedRise(sealDepth);
        const relief = MathUtils.lerp(
          halfFold - sealRise,
          formedFoldOffset * MathUtils.inverseLerp(halfFold, bottomSeal, sealRise),
          fill,
        );
        const formedProgress = isKSeal ? progress ** 2 : MathUtils.smoothstep(progress, 0, 1);
        const foldProgress = MathUtils.lerp(progress, formedProgress, fill);
        const across =
          formPrintArea * (1 - MathUtils.smootherstep(Math.abs(2 * u - 1), 0.4, bodyWidth / width));
        const rise = MathUtils.lerp(
          formedRise(Math.min(distance, sealDepth)) + relief * foldProgress,
          printRise,
          across * MathUtils.smootherstep(progress, 0, 0.4),
        );
        const filmY = height - rise;
        const point = frontHalf
          ? sampleFilmAt(frontPositions, xs, ys, u, filmY)
          : sampleFilmAt(backPositions, xs, ys, 1 - u, filmY);
        const tuck = MathUtils.lerp(
          progress ** 2,
          progress,
          fill * (isPlow ? 1 : isKSeal ? 0.5 : 0),
        );
        const sign = frontHalf ? 1 : -1;
        // Keep the gusset within the film thickness across the band, then ease into the fold.
        const wallDepth = Math.max(0, sign * point.z - insetAt(distance));
        let depth = wallDepth * (1 - tuck);
        const freeSpan = halfGusset - sealDepth;
        if (across > 0 && freeSpan > 0 && progress > 0) {
          // Anchor the depth profile at the seal so the flattening cannot pull it back over the edge.
          let sealEdge = sealDepths.get(u);
          if (sealEdge === undefined) {
            const edge = sampleFilmAt(frontPositions, xs, ys, u, height - sealRise);
            sealEdge = Math.max(0, edge.z - insetAt(sealDepth));
            sealDepths.set(u, sealEdge);
          }
          const formedDepth = formedPrintDepth(
            1 - progress,
            sealEdge,
            (printDepth * freeSpan) / (halfGusset - bottomSeal),
          );
          depth = MathUtils.lerp(depth, Math.min(wallDepth, formedDepth), across);
        }
        point.z = sign * depth;
        if (!frontHalf && tuck > 0) {
          const frontX = sampleFilmAt(frontPositions, xs, ys, u, filmY).x;
          point.x = MathUtils.lerp(point.x, frontX, tuck);
        }
        return point;
      },
      (position, y, u) => {
        const fromSeal = Math.min(y, gusset - y) - sealDepthAt(u);
        const fold =
          MathUtils.smoothstep(fromSeal, -2 * thicknessMm, 0) *
          (1 - MathUtils.smoothstep(fromSeal, 0, halfFold / 6));
        // The two films converge here. Excess clearance can push the liner through the gusset.
        const clearance = MathUtils.lerp(3, 0.1, fold) * thicknessMm;
        containGussetLiner(frontPositions, xs.length, ys.length, position, thicknessMm, clearance);
      },
      mapGussetRow,
      // The front and back panels already close the shared trim edges.
      'sides',
    );
    zipperGrid?.update(faces, xs, ys);
    lastFill = fill;
    lastOpening = opening;
  };
  // Pose-independent bounds keep camera fitting and clipping stable throughout every transition.
  const bounds = new Box3();
  for (const [fill, opening] of [
    [0, 0],
    [1, 0],
    [1, 1],
  ] as const) {
    update(fill, opening);
    faces.forEach((face) => bounds.union(face.outside.boundingBox!));
    if (zipper) {
      bounds.union(zipper.front.boundingBox!).union(zipper.back.boundingBox!);
    }
  }
  return {
    faces,
    panels,
    bounds,
    zipper,
    sealType,
    sealWidthMm,
    thicknessMm,
    gussetMm: gusset,
    update,
    dispose() {
      faces.forEach((face) =>
        [face.outside, face.inside, face.rim].forEach((geometry) => geometry.dispose()),
      );
      zipper?.front.dispose();
      zipper?.back.dispose();
    },
  };
}
