import { Box3, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import { normalizeSealWidthMm } from '../../constants/productOptions';
import {
  getFlatBottomPouchPanels,
  getRenderedDielinePanels,
} from '../../utils/flatBottomPouchDieline';
import { LINER_SEAL_DISTANCE_ATTRIBUTE, type ParametricPouchFace } from './pouchParametricGeometry';
import {
  createParametricPouchSurface,
  createPouchFilmSection,
  updateParametricPouchSurface,
} from './pouchParametricSurface';

type FlatBottomPouchDimensions = {
  width: number;
  height: number;
  gusset: number;
  sealMarginMm?: number | undefined;
  sideGussetTopMm?: number | undefined;
  zipperBand?: { topMm: number; bottomMm: number; endInsetMm: number } | undefined;
  hasZipper?: boolean | undefined;
};

const LARGE_EURO_HANG_HOLE_HEIGHT_MM = 9;
const TOP_HANG_HOLE_CLEARANCE_MM = 2;

/** Five panels share the same formed seam points in every pose. */
export function createFlatBottomPouchParametricGeometry({
  width,
  height,
  gusset,
  sealMarginMm = 6,
  sideGussetTopMm = 0,
  zipperBand,
  hasZipper = sideGussetTopMm > 0 || zipperBand !== undefined,
}: FlatBottomPouchDimensions) {
  if ([width, height, gusset].some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Flat bottom pouch dimensions must be finite positive millimetres.');
  }

  const creaseInsetMm = normalizeSealWidthMm(sealMarginMm);
  const seal = Math.min(creaseInsetMm, width / 4, height / 4, gusset / 4);
  const thicknessMm = Math.min(0.1, width / 100, height / 100, gusset / 100);
  // Keep a positive side wall for legacy measurements at or beyond the bottom cut.
  const sideTop = MathUtils.clamp(
    Number.isFinite(sideGussetTopMm) ? sideGussetTopMm : 0,
    0,
    height - seal,
  );
  const panels = getRenderedDielinePanels(getFlatBottomPouchPanels({ width, height, gusset }), {
    productType: 'Flat Bottom Pouch',
    hasStandardZipper: sideTop > 0,
    standardZipperY: sideTop,
  });
  const cut = height - panels.find(({ id }) => id === 'leftGusset')!.height;
  const halfGusset = gusset / 2;
  const tuckHeight = Math.min(halfGusset, width * 0.42, height * 0.22);
  const filmBow = Math.min(width * 0.12, gusset * 0.16);
  const sideBulge = Math.min(width, gusset) * 0.035;
  const bandBottom = MathUtils.clamp(zipperBand?.bottomMm ?? 0, 0, height - seal);
  const bandTop = MathUtils.clamp(zipperBand?.topMm ?? 0, 0, bandBottom);
  const bandInset = MathUtils.clamp(zipperBand?.endInsetMm ?? 0, 0, width / 4);
  const bondedEndWidth = Math.max(seal, bandInset);
  const openSideStart = Math.max(cut, bandBottom);
  const shoulderStart = Math.max(openSideStart, seal);
  // The highest allowed hang hole starts at the top crease.
  const hangHoleClearanceEnd =
    creaseInsetMm + LARGE_EURO_HANG_HOLE_HEIGHT_MM + TOP_HANG_HOLE_CLEARANCE_MM;
  const filledShoulderStart = Math.min(
    height - seal,
    Math.max(shoulderStart, hangHoleClearanceEnd),
  );
  // Leave room for the shoulder even when a measured zipper is unusually low.
  const shoulderEnd = Math.max(height * 0.67, MathUtils.lerp(shoulderStart, height, 0.5));
  let filledShoulderEnd = Math.max(shoulderEnd, MathUtils.lerp(filledShoulderStart, height, 0.5));
  if (!hasZipper) {
    // Unzipped pouches reach their upright sides just below the top seal.
    filledShoulderEnd = Math.max(height * 0.18, MathUtils.lerp(filledShoulderStart, height, 0.1));
  } else if (cut > 0 || bandBottom > 0) {
    // Zipped pouches use a shorter transition below the bonded collar in the filled pose.
    filledShoulderEnd = MathUtils.lerp(filledShoulderStart, filledShoulderEnd, 0.5);
  }
  const shoulderShare = 0.85;
  const openSeamShare = 0.72;
  const openSideEnd = Math.min(openSideStart + halfGusset, shoulderEnd);
  const sideOpeningAt = (y: number) =>
    openSideStart > 0 ? MathUtils.smootherstep(y, openSideStart, openSideEnd) : 1;
  const sideSealAt = (y: number) => MathUtils.lerp(bondedEndWidth, seal, sideOpeningAt(y));
  const frontColumns = [
    ...new Set([
      ...Array.from({ length: 49 }, (_, index) => index / 48),
      seal / width,
      1 - seal / width,
      ...(zipperBand ? [bandInset / width, 1 - bandInset / width] : []),
    ]),
  ].sort((a, b) => a - b);
  const sideColumns = Array.from({ length: 25 }, (_, index) => index / 24);
  const bottomRows = sideColumns.map((u) => u * gusset);
  const faceRows = [
    ...new Set([
      ...Array.from({ length: 49 }, (_, index) => (height * index) / 48),
      seal,
      cut,
      ...(zipperBand ? [bandTop, (bandTop + bandBottom) / 2, bandBottom] : []),
      shoulderStart,
      shoulderEnd,
      filledShoulderStart,
      filledShoulderEnd,
      openSideEnd,
      height - seal,
      height - 2 * tuckHeight,
    ]),
  ].sort((a, b) => a - b);
  // The texture still covers the full source panel, so a trimmed side starts at its original V.
  const sideRows = faceRows.filter((y) => y >= cut);
  const front = createParametricPouchSurface('front', 'front', frontColumns, faceRows, height);
  const back = createParametricPouchSurface('back', 'back', frontColumns, faceRows, height);
  const left = createParametricPouchSurface(
    'leftGusset',
    'leftGusset',
    sideColumns,
    sideRows,
    height,
  );
  const right = createParametricPouchSurface(
    'rightGusset',
    'rightGusset',
    sideColumns,
    sideRows,
    height,
  );
  const bottom = createParametricPouchSurface('bottom', 'bottom', frontColumns, bottomRows, gusset);
  const faces = [front, back, left, right, bottom];
  if (hasZipper) {
    // The liner ends at the welded side seals, where offset film layers can overlap the shell.
    const sideLinerOverlap = Math.max(8 * thicknessMm, halfGusset / 64);
    for (const [face, columns, rows, span] of [
      [front, frontColumns, faceRows, width],
      [back, frontColumns, faceRows, width],
      [left, sideColumns, sideRows, gusset],
      [right, sideColumns, sideRows, gusset],
    ] as const) {
      const distances = rows.flatMap((y) => {
        const sideSeal = sideSealAt(y) + sideLinerOverlap;
        return columns.map((u) => Math.min(u, 1 - u) * span - sideSeal);
      });
      face.inside.setAttribute(
        LINER_SEAL_DISTANCE_ATTRIBUTE,
        new Float32BufferAttribute(distances, 1),
      );
    }
  }
  const extent = new Vector3(width / 2 + sideBulge, height / 2, halfGusset).addScalar(thicknessMm);
  const bounds = new Box3(extent.clone().negate(), extent);

  let lastFill = -1;
  let lastOpening = -1;
  function update(fillValue: number, openingValue = 0) {
    const fill = Number.isFinite(fillValue) ? MathUtils.clamp(fillValue, 0, 1) : 1;
    const opening = Number.isFinite(openingValue) ? MathUtils.clamp(openingValue, 0, 1) : 0;
    if (fill === lastFill && opening === lastOpening) {
      return;
    }

    const sections = new Map<
      number,
      {
        film: ReturnType<typeof createPouchFilmSection>;
        sideSeal: number;
        edgeX: number;
        depth: number;
        inset: number;
        swell: number;
        rise: number;
      }
    >();
    function sectionAt(y: number) {
      const cached = sections.get(y);
      if (cached) {
        return cached;
      }
      const shoulder = MathUtils.smootherstep(y, shoulderStart, shoulderEnd);
      const filledShoulder = MathUtils.smootherstep(y, filledShoulderStart, filledShoulderEnd);
      const bodySpread = MathUtils.smootherstep(y, shoulderStart, height);
      // Keep the filled header flat and return to the same lower taper below the shoulder.
      const filledBodySpread = MathUtils.lerp(
        MathUtils.smootherstep(y, filledShoulderStart, height),
        bodySpread,
        filledShoulder,
      );
      const filledSpread = MathUtils.lerp(filledBodySpread, filledShoulder, shoulderShare);
      const openedSpread = MathUtils.lerp(bodySpread, shoulder, shoulderShare);
      const spread = MathUtils.lerp(filledSpread, openedSpread, opening);
      const curveWeight = spread * (1 - spread);
      const bodyBow = fill * filmBow * curveWeight;
      const depthRange = halfGusset - thicknessMm;
      const mouthDepth = fill * opening * (1 - shoulder) * depthRange;
      // The zipper ends stay bonded through the band while the middle of the lips can bow apart.
      const openSide = sideOpeningAt(y);
      const sideSeal = sideSealAt(y);
      const filmWidth = width - 2 * sideSeal;
      const lipBow = Math.min(
        filmWidth * 0.14,
        mouthDepth * MathUtils.lerp(0.55, shoulderShare - openSeamShare, openSide),
      );
      const film = createPouchFilmSection(filmWidth, (bodyBow + lipBow) / filmWidth);
      const depth =
        thicknessMm + fill * spread * depthRange - bodyBow + mouthDepth * openSeamShare * openSide;
      const edgeX = film.halfWidth + sideSeal;
      const section = {
        film,
        sideSeal,
        edgeX,
        depth,
        inset: Math.min(film.halfWidth, Math.sqrt(Math.max(0, halfGusset ** 2 - depth ** 2))),
        swell: sideBulge * fill * 4 * curveWeight,
        rise: (1 - fill) * tuckHeight * MathUtils.smoothstep(y, height - 2 * tuckHeight, height),
      };
      sections.set(y, section);
      return section;
    }

    function mainPoint(sign: 1 | -1, u: number, y: number) {
      const { film, sideSeal, edgeX, depth } = sectionAt(y);
      const x = u * width;
      const point =
        x < sideSeal
          ? new Vector3(x - edgeX, 0, 0)
          : x > width - sideSeal
            ? new Vector3(edgeX - (width - x), 0, 0)
            : film.sample(x - sideSeal);
      return point.set(sign * point.x, height / 2 - y, sign * (depth + point.z));
    }

    function sidePoint(sign: 1 | -1, u: number, y: number) {
      const { edgeX, depth, inset, swell, rise } = sectionAt(y);
      const fold = 1 - Math.abs(2 * u - 1);
      return new Vector3(
        sign * (edgeX - inset * fold + swell * Math.sin(Math.PI * u) ** 2),
        height / 2 - y + rise * fold,
        sign * (1 - 2 * u) * depth,
      );
    }

    function fitFoldedInside(position: Vector3, y: number) {
      // At a compressed fold, the nominal liner offset can exit the front/back shell.
      const limit = sectionAt(y).depth - thicknessMm * 0.1;
      position.z = MathUtils.clamp(position.z, -limit, limit);
    }

    const updateFace = (
      face: ParametricPouchFace,
      columns: readonly number[],
      rows: readonly number[],
      sourceHeight: number,
      point: (u: number, y: number) => Vector3,
      fitInside?: (position: Vector3, y: number) => void,
    ) =>
      updateParametricPouchSurface(
        face,
        columns,
        rows,
        sourceHeight,
        thicknessMm,
        point,
        fitInside,
      );

    updateFace(front, frontColumns, faceRows, height, (u, y) => mainPoint(1, u, y));
    updateFace(back, frontColumns, faceRows, height, (u, y) => mainPoint(-1, u, y));
    updateFace(left, sideColumns, sideRows, height, (u, y) => sidePoint(-1, u, y), fitFoldedInside);
    updateFace(right, sideColumns, sideRows, height, (u, y) => sidePoint(1, u, y), fitFoldedInside);
    updateFace(
      bottom,
      frontColumns,
      bottomRows,
      gusset,
      (u, y) => {
        const t = y / gusset;
        return sidePoint(-1, 1 - t, height).lerp(sidePoint(1, t, height), u);
      },
      (position) => fitFoldedInside(position, height),
    );
    lastFill = fill;
    lastOpening = opening;
  }

  update(1);
  return {
    faces,
    panels,
    bounds,
    thicknessMm,
    update,
    dispose() {
      faces.forEach(({ outside, inside, rim }) =>
        [outside, inside, rim].forEach((geometry) => geometry.dispose()),
      );
    },
  };
}
