import { Box3, MathUtils, Vector3 } from 'three';
import type { PouchRenderProductConfig } from '../../types';
import { normalizeSealWidthMm } from '../../constants/productOptions';
import { getThreeSideSealBagPanels } from '../../utils/threeSideSealBagDieline';
import {
  createPouchFilmSection,
  createParametricPouchZipperGrid,
  createParametricPouchSurface,
  getFilledPouchDepthFactor,
  updateParametricPouchSurface,
} from './pouchParametricSurface';

type Product = Pick<PouchRenderProductConfig, 'width' | 'height' | 'addOns'> & {
  sealMarginMm?: number | undefined;
  addOnConfigs: Pick<PouchRenderProductConfig['addOnConfigs'], 'zipper'>;
};
type FaceId = 'front' | 'back';

/** Two knife faces with a closed filled top; no gusset or GLB calibration. */
export function createFlatPouchParametricGeometry(product: Product) {
  const { width, height } = product;
  if ([width, height].some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Flat pouch dimensions must be finite positive millimetres.');
  }
  const sealWidthMm = normalizeSealWidthMm(product.sealMarginMm ?? 6);
  // Only the reference rendering is bounded for malformed/tiny legacy dimensions.
  const seal = Math.min(sealWidthMm, width / 4, height / 4);
  const thicknessMm = Math.min(0.1, width / 100, height / 100);
  const bodyWidth = width - 2 * seal;
  // A 102 × 152 mm pouch reaches about 15 mm of total depth at full preview.
  const maxBulge = Math.min(0.085, (height * 0.05) / bodyWidth);
  const panels = getThreeSideSealBagPanels({ width, height });
  const zipperType = product.addOns.includes('powder_proof_zipper')
    ? 'powder_proof_zipper'
    : product.addOns.includes('standard_zipper')
      ? 'standard_zipper'
      : null;
  const zipperY = Number.isFinite(product.addOnConfigs.zipper.y)
    ? product.addOnConfigs.zipper.y
    : height / 4;
  const xs = [
    ...new Set([...Array.from({ length: 49 }, (_, i) => i / 48), seal / width, 1 - seal / width]),
  ].sort((a, b) => a - b);
  const filmRows = [
    ...Array.from({ length: 33 }, (_, i) => (height * i) / 32),
    seal,
    height - seal,
  ];
  const zipperGrid = zipperType
    ? createParametricPouchZipperGrid(width, height, seal, zipperY, zipperType, xs, filmRows)
    : undefined;
  const zipper = zipperGrid?.zipper;
  // Share every band row so zipper triangles and the film below them deform together.
  const ys = [...new Set([...filmRows, ...(zipperGrid?.rows ?? [])])].sort((a, b) => a - b);
  const faces = panels.map((panel) =>
    createParametricPouchSurface(panel.id as FaceId, panel.id as FaceId, xs, ys, height),
  );
  let lastProgress = -1;
  const update = (value: number) => {
    const progress = Number.isFinite(value) ? MathUtils.clamp(value, 0, 1) : 1;
    if (progress === lastProgress) {
      return;
    }
    const sections = new Map<number, ReturnType<typeof createPouchFilmSection>>();
    const point = (side: FaceId, u: number, y: number) => {
      let section = sections.get(y);
      if (!section) {
        const depth = getFilledPouchDepthFactor(y, height, seal, height - seal);
        section = createPouchFilmSection(bodyWidth, maxBulge * progress * depth);
        sections.set(y, section);
      }
      const sign = side === 'front' ? 1 : -1;
      const x = width * u;
      const position =
        x < seal
          ? new Vector3(-section.halfWidth - seal + x, 0, 0)
          : x > width - seal
            ? new Vector3(section.halfWidth + x - width + seal, 0, 0)
            : section.sample(x - seal);
      return position.set(sign * position.x, height / 2 - y, sign * (thicknessMm + position.z));
    };
    for (const face of faces) {
      updateParametricPouchSurface(face, xs, ys, height, thicknessMm, (u, y) =>
        point(face.id as FaceId, u, y),
      );
    }
    zipperGrid?.update(faces, xs, ys);
    lastProgress = progress;
  };
  update(1);
  const bounds = new Box3();
  faces.forEach((face) => bounds.union(face.outside.boundingBox!));
  if (zipper) {
    bounds.union(zipper.front.boundingBox!).union(zipper.back.boundingBox!);
  }
  return {
    faces,
    panels,
    bounds,
    zipper,
    sealWidthMm,
    thicknessMm,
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
