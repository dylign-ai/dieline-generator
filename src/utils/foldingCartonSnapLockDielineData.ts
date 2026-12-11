/**
 * Snap Lock（插锁底）刀模。
 *
 * 在 double_tuck 母版上只替换四块底：
 *   HB  接收槽（Receiver）
 *   FB  主舌（Main Tongue）
 *   FRB / FLB  左右翼
 *
 * 3D 咬合动画见 foldingCartonPreviewModel 中 SNAP_LOCK_* 运动参数。
 */
import type { FoldingCartonFaceId } from '../types';
import {
  composeFoldingCartonBottomVariant,
  getHorizontalBottomHinge,
  getMotherFace,
  keepMotherSharedFolds,
  replaceMotherBottomCutBoundary,
  type FoldingCartonBottomHinge,
} from './foldingCartonBottomVariantGeometry';
import {
  buildFoldingCartonOuterBleedPath,
  dlistBounds,
  getFoldingCartonMotherGeometry,
  type FoldingCartonMotherGeometry,
  type FoldingCartonToolGeometry,
  type MotherFace,
  type MotherPathCommand,
} from './foldingCartonDielineData';

// 母版保留粘合襟、盒身与完整顶盖；此处只换底部四块。
const SNAP_LOCK_CORNER_RADIUS_MM = 5;
const SNAP_LOCK_GEOMETRY_EPSILON = 0.0001;
const SNAP_LOCK_MAIN_DEPTH_WIDTH_RATIO = 0.769312;
const SNAP_LOCK_MAIN_DEPTH_LENGTH_LIMIT_RATIO = 0.68;
const SNAP_LOCK_SIDE_DEPTH_LENGTH_LIMIT_RATIO = 0.46;

const SNAP_LOCK_SHOULDER_WIDTH_RATIO = 0.501725;
const SNAP_LOCK_SIDE_SHOULDER_LENGTH_LIMIT_RATIO = 0.335;
const SNAP_FACE_LABELS: Partial<Record<FoldingCartonFaceId, string>> = {
  HB: 'Snap Lock Receiver',
  FRB: 'Snap Lock Right Wing',
  FB: 'Snap Lock Main Tongue',
  FLB: 'Snap Lock Left Wing',
};

interface SnapLockLayout {
  x0: number;
  x1: number;
  x2: number;
  x3: number;
  x4: number;
  x5: number;
  hb: FoldingCartonBottomHinge;
  frb: FoldingCartonBottomHinge;
  fb: FoldingCartonBottomHinge;
  flb: FoldingCartonBottomHinge;
  radius: number;
  mainRadiusX: number;
  mainRadiusY: number;
  receiverLeft: number;
  receiverRight: number;
  tongueLeft: number;
  tongueRight: number;
  rightWingMid: number;
  leftWingMid: number;
  hbShoulderY: number;
  hbBottom: number;
  fbShoulderY: number;
  fbBottom: number;
  rightShoulderY: number;
  rightBottom: number;
  leftShoulderY: number;
  leftBottom: number;
}

function move(x: number, y: number): MotherPathCommand {
  return { mtd: 'M', x, y };
}

function line(x: number, y: number): MotherPathCommand {
  return { mtd: 'L', x, y };
}

function quad(cx: number, cy: number, x: number, y: number): MotherPathCommand {
  return { mtd: 'Q', cx, cy, x, y };
}

function close(): MotherPathCommand {
  return { mtd: 'Z' };
}

function buildSnapLockLayout(
  length: number,
  width: number,
  mother: FoldingCartonMotherGeometry,
): SnapLockLayout {
  const safeLength = Math.max(1, length);
  const safeWidth = Math.max(1, width);
  const [x0, x1, x2, x3, x4, x5] = mother.targetXAnchors;
  const hFace = getMotherFace(mother, 'H');
  const hBounds = dlistBounds(hFace.dlist);
  const hb = { left: x1, right: x2, y: hBounds.maxY };
  const frb = { left: x2, right: x3, y: getHorizontalBottomHinge(mother, 'FR').y };
  const fb = { left: x3, right: x4, y: getHorizontalBottomHinge(mother, 'F').y };
  const flb = { left: x4, right: x5, y: getHorizontalBottomHinge(mother, 'FL').y };
  // The narrowest tongue is L / 3. Two rounded ends must fit within it.
  const radius = Math.min(SNAP_LOCK_CORNER_RADIUS_MM, safeWidth * 0.08, safeLength / 6);
  // For a wide box, stretch the square main-flap profile in its folding
  // direction so the tongue can still reach past the receiver shoulder.
  const mainProfileWidth = Math.min(safeWidth, safeLength);
  const mainDepthScale = safeWidth / mainProfileWidth;
  const mainRadiusX = Math.min(radius, mainProfileWidth * 0.08);
  const tongueWidth = Math.min(
    Math.max(1, safeLength - mainRadiusX * 2),
    Math.max(safeLength - safeWidth, safeLength / 3),
  );
  const tongueInset = (safeLength - tongueWidth) / 2;
  const mainProfileDepth = Math.min(
    mainProfileWidth * SNAP_LOCK_MAIN_DEPTH_WIDTH_RATIO,
    safeLength * SNAP_LOCK_MAIN_DEPTH_LENGTH_LIMIT_RATIO,
  );
  const mainProfileShoulder = Math.max(
    0,
    Math.min(
      mainProfileWidth * SNAP_LOCK_SHOULDER_WIDTH_RATIO,
      safeLength / 2,
      mainProfileDepth - mainRadiusX * 2,
    ),
  );
  const mainDepth = mainProfileDepth * mainDepthScale;
  const mainShoulder = mainProfileShoulder * mainDepthScale;
  const sideDepth = Math.min(
    safeWidth * SNAP_LOCK_MAIN_DEPTH_WIDTH_RATIO,
    safeLength * SNAP_LOCK_SIDE_DEPTH_LENGTH_LIMIT_RATIO,
  );
  const sideShoulder = Math.max(
    0,
    Math.min(
      safeWidth * SNAP_LOCK_SHOULDER_WIDTH_RATIO,
      safeLength * SNAP_LOCK_SIDE_SHOULDER_LENGTH_LIMIT_RATIO,
      sideDepth - radius * 2,
    ),
  );

  return {
    x0,
    x1,
    x2,
    x3,
    x4,
    x5,
    hb,
    frb,
    fb,
    flb,
    radius,
    mainRadiusX,
    mainRadiusY: mainRadiusX * mainDepthScale,
    receiverLeft: hb.left + tongueInset,
    receiverRight: hb.right - tongueInset,
    tongueLeft: fb.left + tongueInset,
    tongueRight: fb.right - tongueInset,
    rightWingMid: (frb.left + frb.right) / 2,
    leftWingMid: (flb.left + flb.right) / 2,
    hbShoulderY: hb.y + mainShoulder,
    hbBottom: hb.y + mainDepth,
    fbShoulderY: fb.y + mainShoulder,
    fbBottom: fb.y + mainDepth,
    rightShoulderY: frb.y + sideShoulder,
    rightBottom: frb.y + sideDepth,
    leftShoulderY: flb.y + sideShoulder,
    leftBottom: flb.y + sideDepth,
  };
}

function buildSnapLockBottomFaces(layout: SnapLockLayout): readonly MotherFace[] {
  const {
    hb,
    frb,
    fb,
    flb,
    radius,
    mainRadiusX,
    mainRadiusY,
    receiverLeft,
    receiverRight,
    tongueLeft,
    tongueRight,
    rightWingMid,
    leftWingMid,
    hbShoulderY,
    hbBottom,
    fbShoulderY,
    fbBottom,
    rightShoulderY,
    rightBottom,
    leftShoulderY,
    leftBottom,
  } = layout;

  return [
    {
      id: 'HB',
      dlist: [
        move(hb.left, hb.y),
        line(hb.right, hb.y),
        line(hb.right, hbBottom),
        line(receiverRight + mainRadiusX, hbBottom),
        quad(receiverRight, hbBottom, receiverRight, hbBottom - mainRadiusY),
        line(receiverRight, hbShoulderY),
        line(receiverLeft, hbShoulderY),
        line(receiverLeft, hbBottom - mainRadiusY),
        quad(receiverLeft, hbBottom, receiverLeft - mainRadiusX, hbBottom),
        line(hb.left, hbBottom),
        close(),
      ],
    },
    {
      id: 'FRB',
      dlist: [
        move(frb.left, frb.y),
        line(frb.right, frb.y),
        line(frb.right, rightBottom),
        line(rightWingMid, rightBottom),
        quad(rightWingMid - 3, rightBottom, rightWingMid - 3, rightBottom - radius),
        line(rightWingMid, rightShoulderY),
        close(),
      ],
    },
    {
      id: 'FB',
      dlist: [
        move(fb.left, fb.y),
        line(fb.right, fb.y),
        line(tongueRight, fbShoulderY),
        line(tongueRight, fbBottom - mainRadiusY),
        quad(tongueRight, fbBottom, tongueRight - mainRadiusX, fbBottom),
        line(tongueLeft + mainRadiusX, fbBottom),
        quad(tongueLeft, fbBottom, tongueLeft, fbBottom - mainRadiusY),
        line(tongueLeft, fbShoulderY),
        close(),
      ],
    },
    {
      id: 'FLB',
      dlist: [
        move(flb.left, flb.y),
        line(flb.right, flb.y),
        line(leftWingMid, leftShoulderY),
        line(leftWingMid + 3, leftBottom - radius),
        quad(leftWingMid + 3, leftBottom, leftWingMid, leftBottom),
        line(flb.left, leftBottom),
        close(),
      ],
    },
  ];
}

function buildSnapLockCuts(
  mother: FoldingCartonMotherGeometry,
  layout: SnapLockLayout,
): readonly MotherPathCommand[] {
  const {
    x1,
    x2,
    x3,
    x4,
    x5,
    hb,
    frb,
    fb,
    flb,
    radius,
    mainRadiusX,
    mainRadiusY,
    receiverLeft,
    receiverRight,
    tongueLeft,
    tongueRight,
    rightWingMid,
    leftWingMid,
    hbShoulderY,
    hbBottom,
    fbShoulderY,
    fbBottom,
    rightShoulderY,
    rightBottom,
    leftShoulderY,
    leftBottom,
  } = layout;
  const bottomReplacement: readonly MotherPathCommand[] = [
    line(x5, flb.y),
    line(leftWingMid, leftShoulderY),
    line(leftWingMid + 3, leftBottom - radius),
    quad(leftWingMid + 3, leftBottom, leftWingMid, leftBottom),
    line(flb.left, leftBottom),
    line(x4, fb.y),
    line(tongueRight, fbShoulderY),
    line(tongueRight, fbBottom - mainRadiusY),
    quad(tongueRight, fbBottom, tongueRight - mainRadiusX, fbBottom),
    line(tongueLeft + mainRadiusX, fbBottom),
    quad(tongueLeft, fbBottom, tongueLeft, fbBottom - mainRadiusY),
    line(tongueLeft, fbShoulderY),
    line(x3, fb.y),
    line(frb.right, frb.y),
    line(frb.right, rightBottom),
    line(rightWingMid, rightBottom),
    quad(rightWingMid - 3, rightBottom, rightWingMid - 3, rightBottom - radius),
    line(rightWingMid, rightShoulderY),
    line(frb.left, frb.y),
    line(x2, hb.y),
    line(x2, hbBottom),
    line(receiverRight + mainRadiusX, hbBottom),
    quad(receiverRight, hbBottom, receiverRight, hbBottom - mainRadiusY),
    line(receiverRight, hbShoulderY),
    line(receiverLeft, hbShoulderY),
    line(receiverLeft, hbBottom - mainRadiusY),
    quad(receiverLeft, hbBottom, receiverLeft - mainRadiusX, hbBottom),
    line(x1, hbBottom),
    line(x1, hb.y),
  ];
  return replaceMotherBottomCutBoundary(mother, bottomReplacement);
}

function buildSnapLockCreases(
  mother: FoldingCartonMotherGeometry,
  layout: SnapLockLayout,
): FoldingCartonMotherGeometry['folds'] {
  const sharedFolds = keepMotherSharedFolds(mother).filter(([, y1, , y2]) => {
    const isHorizontal = Math.abs(y1 - y2) <= SNAP_LOCK_GEOMETRY_EPSILON;
    return !isHorizontal || Math.max(y1, y2) < layout.hb.y - SNAP_LOCK_GEOMETRY_EPSILON;
  });
  const bottomHinges = [layout.hb, layout.frb, layout.fb, layout.flb];

  return [
    ...sharedFolds,
    ...bottomHinges.map(({ left, right, y }) => [left, y, right, y] as const),
  ];
}

export function getFoldingCartonSnapLockGeometry(
  length: number,
  width: number,
  height: number,
): FoldingCartonToolGeometry {
  const mother = getFoldingCartonMotherGeometry(length, width, height);
  const layout = buildSnapLockLayout(length, width, mother);
  const cuts = buildSnapLockCuts(mother, layout);
  return composeFoldingCartonBottomVariant(mother, {
    faces: buildSnapLockBottomFaces(layout),
    cuts,
    folds: buildSnapLockCreases(mother, layout),
    labels: SNAP_FACE_LABELS,
    outerBleedPath: buildFoldingCartonOuterBleedPath(cuts),
  });
}
