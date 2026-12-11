import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { toGeometryProduct, type DielineConfig } from '../core/config';
import {
  buildFoldingCartonPreviewModel,
  getFoldingCartonPreviewTriangleIndices,
} from '../utils/foldingCartonPreviewModel';
import {
  buildMailerboxPreviewModel,
  getMailerboxPreviewTriangleIndices,
} from '../utils/mailerboxPreviewModel';
import { createFlatPouchParametricGeometry } from './parametric/flatPouchParametricModel';
import { createFlatBottomPouchParametricGeometry } from './parametric/flatBottomPouchParametricModel';
import { createStandUpPouchParametricGeometry } from './parametric/standUpPouchParametricModel';
import { createStickPackParametricGeometry } from './parametric/stickPackParametricModel';
import type { ParametricPouchGeometry } from './parametric/pouchParametricGeometry';
import { createShoppingBagDetailedGeometry } from './shoppingBagDetailedGeometry';
import {
  getZipperHalfSpanMm,
  isStandardGeometryZipperAddOn,
  isZipperAddOn,
} from '../utils/zipperHalfSpan';

export type PreviewMode = 'formed' | 'open' | 'flat';
type Vertex = { position: readonly [number, number, number] };
type BoardFace = {
  visible: boolean;
  vertices: readonly Vertex[];
  innerVertices: readonly Vertex[];
  edgeFaces: ReadonlyArray<{ vertices: readonly Vertex[] }>;
};

function buildBoardMesh<T extends BoardFace>(
  faces: readonly T[],
  triangulate: (face: T) => readonly number[],
) {
  const positions: number[] = [];
  const push = (vertices: readonly Vertex[], indices: readonly number[]) => {
    for (const index of indices) {
      positions.push(...vertices[index]!.position);
    }
  };
  for (const face of faces) {
    if (!face.visible) {
      continue;
    }
    const indices = triangulate(face);
    push(face.vertices, indices);
    push(face.innerVertices, [...indices].reverse());
    for (const edge of face.edgeFaces) {
      push(edge.vertices, [0, 1, 2, 0, 2, 3]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createPreviewModel(config: DielineConfig, mode: PreviewMode = 'formed') {
  const product = toGeometryProduct(config);
  const object = new Group();
  const paper =
    product.type === 'Folding Carton' ||
    product.type === 'Mailerbox' ||
    product.type === 'Shopping Bag';
  const material = new MeshStandardMaterial({
    color: paper ? '#e6e0d3' : '#dfebdf',
    roughness: paper ? 0.88 : 0.44,
    side: DoubleSide,
  });
  const clearFilm =
    product.type === 'Flat Bottom Pouch' && product.pouchPrinting === 'three_side'
      ? new MeshStandardMaterial({
          color: '#dce6e5',
          roughness: 0.3,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          side: DoubleSide,
        })
      : undefined;
  const append = (geometry: BufferGeometry, surface = material) => {
    if (geometry.getAttribute('position')?.count) {
      object.add(new Mesh(geometry, surface));
    }
  };
  let disposeGeometry: () => void;
  if (product.type === 'Shopping Bag') {
    const asset = createShoppingBagDetailedGeometry(
      product.width,
      product.height,
      product.bottomGusset,
      product.boardThicknessMm,
      mode === 'flat' ? 0 : 1,
    );
    for (const { visible, outside, inside, edges } of asset.faces) {
      if (visible) {
        append(outside);
        append(inside);
        append(edges);
      }
    }
    asset.handles.forEach((handle) => append(handle));
    disposeGeometry = () => asset.dispose();
  } else if (paper) {
    const boardMode = mode === 'formed' ? 'closed' : mode;
    const args = [
      product.width,
      product.height,
      product.bottomGusset,
      boardMode,
      product.boardThicknessMm,
    ] as const;
    const geometry =
      product.type === 'Folding Carton'
        ? buildBoardMesh(
            buildFoldingCartonPreviewModel(...args, product.foldingCartonStyle).faces,
            getFoldingCartonPreviewTriangleIndices,
          )
        : buildBoardMesh(
            buildMailerboxPreviewModel(...args).faces,
            getMailerboxPreviewTriangleIndices,
          );
    append(geometry);
    disposeGeometry = () => geometry.dispose();
  } else {
    const input = { ...product, gusset: product.bottomGusset };
    const zipper = product.addOns.find(isZipperAddOn);
    const { y, gussetTopY } = product.addOnConfigs.zipper;
    const halfSpan = getZipperHalfSpanMm(product.type, zipper);
    const asset: ParametricPouchGeometry =
      product.type === 'Stand-up Pouch'
        ? createStandUpPouchParametricGeometry(input, { designerProfile: true })
        : product.type === 'Flat Pouch'
          ? createFlatPouchParametricGeometry(input)
          : product.type === 'Flat Bottom Pouch'
            ? createFlatBottomPouchParametricGeometry({
                ...input,
                hasZipper: Boolean(zipper),
                sideGussetTopMm: product.addOns.some(isStandardGeometryZipperAddOn)
                  ? (gussetTopY ?? y)
                  : 0,
                ...(zipper
                  ? {
                      zipperBand: {
                        topMm: y - halfSpan,
                        bottomMm: y + halfSpan,
                        endInsetMm: product.sealMarginMm,
                      },
                    }
                  : {}),
              })
            : createStickPackParametricGeometry(input);
    asset.update(mode === 'flat' ? 0 : 1, mode === 'open' ? 1 : 0);
    for (const { id, outside, inside, rim } of asset.faces) {
      const surface = id === 'leftGusset' || id === 'rightGusset' ? clearFilm : undefined;
      append(outside, surface);
      append(inside, surface);
      append(rim, surface);
    }
    if (asset.zipper) {
      append(asset.zipper.front);
      append(asset.zipper.back);
    }
    disposeGeometry = () => asset.dispose();
  }
  return {
    object,
    dispose: () => {
      disposeGeometry();
      material.dispose();
      clearFilm?.dispose();
    },
  };
}
