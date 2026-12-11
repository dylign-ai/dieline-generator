import type { MailerDielineFaceId } from '../types';

export const MAILER_TOOL_REF_W_MM = 202;

export const MAILER_TOOL_REF_H_MM = 62;

export const MAILER_TOOL_EXPORT_BLEED_MM = 5;

export const MAILER_BOX_THICKNESS_MM = 1.5;

type PathCommand = 'M' | 'L' | 'Q' | 'A' | 'Z';

export interface MailerToolFaceEntry {
  id: MailerDielineFaceId;
  label: string;
  d: string;
}

export interface MailerFaceLocalBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface MailerToolPiece extends MailerToolFaceEntry {
  outline: readonly Point[];
  bounds: MailerFaceLocalBounds;
  fillable: boolean;
}

export interface MailerToolGeometry {
  pieces: readonly MailerToolPiece[];
  cutPaths: readonly string[];
  slots: readonly string[];
  creaseLines: ReadonlyArray<readonly [number, number, number, number]>;
  outerBleedPath: string;
  cutFillPath: string;
  bounds: MailerFaceLocalBounds;
}

type MailerTemplateFaceName =
  | 'FT'
  | 'FTL'
  | 'FTR'
  | 'FL'
  | 'F'
  | 'FR'
  | 'FBL'
  | 'FB'
  | 'FBR'
  | 'HL'
  | 'LL'
  | 'L'
  | 'H'
  | 'R'
  | 'RR'
  | 'HR'
  | 'HBL'
  | 'HB'
  | 'HBR';

type MailerTemplatePath = {
  name: string;
  path: string;
  bounds?: MailerFaceLocalBounds;
};

type MailerTemplateFace = MailerTemplatePath & {
  name: MailerTemplateFaceName;
  label: string;
  fillable?: boolean | undefined;
};

type MailerTemplateFold = {
  name: string;
  line: readonly [number, number, number, number];
};

type MailerTemplate = {
  totalX: number;
  totalY: number;
  knifeSize: {
    L: number;
    W: number;
    H: number;
  };
  openParams: ReadonlyArray<
    ReadonlyArray<{
      grade: number | string;
      name: string;
      value: number;
      description: string;
      min: number;
      max: number;
      unit: string;
    }>
  >;
  faces: readonly MailerTemplateFace[];
  cuts: readonly MailerTemplatePath[];
  holes: readonly MailerTemplatePath[];
  bleeds: readonly MailerTemplatePath[];
  folds: readonly MailerTemplateFold[];
};

type ParsedSegment =
  | { command: 'M' | 'L'; values: [number, number] }
  | { command: 'Q'; values: [number, number, number, number] }
  | { command: 'A'; values: [number, number, number, number, number, number, number] }
  | { command: 'Z'; values: [] };

export type Point = {
  x: number;
  y: number;
};

function round(value: number): number {
  return Number(value.toFixed(4));
}

function rectBounds(minX: number, minY: number, maxX: number, maxY: number): MailerFaceLocalBounds {
  return { minX, minY, maxX, maxY };
}

function cleanNumber(value: number): number {
  if (Math.abs(value - Math.round(value)) < 1e-9) {
    return Math.round(value);
  }
  return round(value);
}

function svgNumber(value: number): string {
  return String(cleanNumber(value));
}

function mCmd(x: number, y: number): string {
  return `M${svgNumber(x)},${svgNumber(y)}`;
}

function lCmd(x: number, y: number): string {
  return `L${svgNumber(x)},${svgNumber(y)}`;
}

function aCmd(
  rx: number,
  ry: number,
  arc: number,
  direction: number,
  x: number,
  y: number,
): string {
  return `A${svgNumber(rx)},${svgNumber(ry)} 0 ${arc},${direction} ${svgNumber(x)},${svgNumber(y)}`;
}

function pathFromParts(parts: readonly string[]): string {
  return parts.join(' ');
}

function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

function interpolateNumberTable(
  value: number,
  table: ReadonlyArray<readonly [number, number]>,
): number {
  const points = [...table].sort((left, right) => left[0] - right[0]);
  if (value <= points[0]![0]) {
    return points[0]![1];
  }
  if (value >= points[points.length - 1]![0]) {
    return points[points.length - 1]![1];
  }

  for (let index = 0; index < points.length - 1; index += 1) {
    const [x0, y0] = points[index]!;
    const [x1, y1] = points[index + 1]!;
    if (x0 <= value && value <= x1) {
      return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0);
    }
  }

  return points[points.length - 1]![1];
}

function mailerSlotWidth(thickness: number): number {
  if (thickness < 1.5) {
    return cleanNumber(3 * thickness + 0.5);
  }
  return cleanNumber(roundHalfUp(3 * thickness));
}

function mailerTopEarWidth(height: number, thickness: number): number {
  if (height <= 62) {
    const correction = interpolateNumberTable(thickness, [
      [1, 1],
      [1.5, 0],
      [2, 1],
      [3, -1],
      [4, -3],
      [5, -4],
    ]);
    return cleanNumber(height - 10 + correction);
  }
  if (height <= 80) {
    return cleanNumber(52 - ((height - 62) * 7) / 18);
  }
  return cleanNumber(45 + (height - 80) * 0.6);
}

function mailerTopEarRadius(width: number): number {
  return cleanNumber(Math.ceil(width / 4));
}

function mailerTopTabBevel(thickness: number): number {
  if (thickness <= 1) {
    return 1.5;
  }
  if (thickness <= 1.5) {
    return 2.5;
  }
  return cleanNumber(thickness);
}

function mailerFoldCornerRadius(thickness: number): number {
  if (thickness <= 1) {
    return 0.75;
  }
  if (thickness <= 2) {
    return 1;
  }
  return cleanNumber(thickness / 2 + 0.5);
}

function mailerSideCornerRadius(thickness: number): number {
  if (thickness <= 1) {
    return 0.75;
  }
  if (thickness <= 2) {
    return 1.5;
  }
  return cleanNumber(0.75 * thickness + 0.75);
}

function mailerSideNotchDepth(slot: number, thickness: number): number {
  return cleanNumber(slot / 2 + (thickness <= 1.5 ? 1.25 : 2));
}

function mailerTabCornerRadius(thickness: number): number {
  if (thickness <= 1) {
    return 1;
  }
  if (thickness <= 2) {
    return 1.5;
  }
  return cleanNumber(0.75 * thickness);
}

function mailerHingeBottomRadius(thickness: number): number {
  return mailerTabCornerRadius(thickness);
}

function mailerHingeBottomEdgeOffset(thickness: number): number {
  if (thickness <= 1.5) {
    return cleanNumber(thickness - 0.5);
  }
  return mailerTabCornerRadius(thickness);
}

function mailerHingeBottomOuterLip(thickness: number): number {
  return cleanNumber(
    interpolateNumberTable(thickness, [
      [1, 1.5],
      [1.5, 0.5],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
    ]),
  );
}

function mailerTabCutOffset(thickness: number): number {
  return cleanNumber(Math.max(3, 2 * mailerTabCornerRadius(thickness)));
}

function mailerTabLipOffset(thickness: number): number {
  return cleanNumber(
    interpolateNumberTable(thickness, [
      [1, 2],
      [1.5, 1.5],
      [2, 1],
      [3, 1.5],
      [4, 2],
      [5, 2.5],
    ]),
  );
}

function mailerTabPreArcOffset(thickness: number): number {
  return cleanNumber(
    interpolateNumberTable(thickness, [
      [1, 0.41143782776615],
      [1.5, 0],
      [2, 0.5],
      [3, 0.75],
      [4, 1],
      [5, 1.25],
    ]),
  );
}

function mailerHFaceTransitionOffset(thickness: number): number {
  if (thickness <= 1.5) {
    return 0;
  }
  return mailerTabPreArcOffset(thickness);
}

function mailerBridgeYOffset(thickness: number): number {
  if (thickness <= 2) {
    return cleanNumber(thickness);
  }
  return cleanNumber(mailerFoldCornerRadius(thickness));
}

function mailerNotchOuterMargin(thickness: number): number {
  return cleanNumber(
    interpolateNumberTable(thickness, [
      [1, 0.25],
      [1.5, 0.5],
      [2, 0.5],
      [3, 1],
      [4, 1.5],
      [5, 2],
    ]),
  );
}

function mailerRectPath(x: number, y: number, width: number, height: number): string {
  return pathFromParts([
    mCmd(x, y),
    lCmd(x + width, y),
    lCmd(x + width, y + height),
    lCmd(x, y + height),
    lCmd(x, y),
    'Z',
  ]);
}

function mailerRoundedSlotPath(
  x: number,
  y1: number,
  y2: number,
  slotDepth: number,
  side: 'left' | 'right',
  arcDirection: number,
): string {
  const radius = slotDepth / 2;
  if (side === 'left') {
    return pathFromParts([
      mCmd(x, y1),
      aCmd(radius, radius, 0, arcDirection, x + radius, y1 - radius),
      lCmd(x + radius, y1 - radius),
      aCmd(radius, radius, 0, arcDirection, x + slotDepth, y1),
      lCmd(x + slotDepth, y2),
      aCmd(radius, radius, 0, arcDirection, x + radius, y2 + radius),
      lCmd(x + radius, y2 + radius),
      aCmd(radius, radius, 0, arcDirection, x, y2),
      lCmd(x, y1),
      'Z',
    ]);
  }

  return pathFromParts([
    mCmd(x, y1),
    aCmd(radius, radius, 0, arcDirection, x - radius, y1 - radius),
    lCmd(x - radius, y1 - radius),
    aCmd(radius, radius, 0, arcDirection, x - slotDepth, y1),
    lCmd(x - slotDepth, y2),
    aCmd(radius, radius, 0, arcDirection, x - radius, y2 + radius),
    lCmd(x - radius, y2 + radius),
    aCmd(radius, radius, 0, arcDirection, x, y2),
    lCmd(x, y1),
    'Z',
  ]);
}

function mailerAngleOffsets(radius: number, angle: number): { dx: number; dy: number } {
  const sweep = ((90 - angle) * Math.PI) / 180;
  return {
    dx: radius * (1 - Math.cos(sweep)),
    dy: radius * Math.sin(sweep),
  };
}

type MailerPanelBox = readonly [number, number, number, number];

function mailerSideFlapGeometry(face: MailerPanelBox, thickness: number) {
  const [, y, width, height] = face;
  const sideR = mailerSideCornerRadius(thickness);
  const outerR = 15;
  const atScale = (scale: number) => {
    const topAngle = 20 * scale;
    const bottomAngle = 19 * scale;
    const top = mailerAngleOffsets(sideR, topAngle);
    const bottom = mailerAngleOffsets(sideR, bottomAngle);
    const outerTop = mailerAngleOffsets(outerR, topAngle);
    const outerBottom = mailerAngleOffsets(outerR, bottomAngle);
    const topLineDy = Math.tan((topAngle * Math.PI) / 180) * (width - top.dx - outerTop.dx);
    const bottomLineDy =
      Math.tan((bottomAngle * Math.PI) / 180) * (width - bottom.dx - outerBottom.dx);
    return {
      top,
      bottom,
      outerTop,
      outerBottom,
      topArcY: y + top.dy + topLineDy + outerTop.dy,
      bottomArcY: y + height - bottom.dy - bottomLineDy - outerBottom.dy,
    };
  };
  let shape = atScale(1);
  // Narrow boxes still use the full flap depth. Reduce only its taper when
  // the two rounded shoulders would cross, leaving a board-thickness web.
  if (shape.topArcY + thickness > shape.bottomArcY) {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      const candidate = atScale(mid);
      if (candidate.topArcY + thickness <= candidate.bottomArcY) {
        low = mid;
      } else {
        high = mid;
      }
    }
    shape = atScale(low);
  }
  const { top, bottom, outerTop, outerBottom } = shape;

  return {
    sideR,
    outerR,
    topDx: top.dx,
    topDy: top.dy,
    bottomDx: bottom.dx,
    bottomDy: bottom.dy,
    outerTopDx: outerTop.dx,
    outerTopDy: outerTop.dy,
    outerBottomDx: outerBottom.dx,
    outerBottomDy: outerBottom.dy,
    topArcY: shape.topArcY,
    bottomArcY: shape.bottomArcY,
  };
}

function mailerSideFlapPath(
  face: MailerPanelBox,
  side: 'left' | 'right',
  thickness: number,
): string {
  const [x, y, width, height] = face;
  const g = mailerSideFlapGeometry(face, thickness);
  if (side === 'left') {
    const inner = x + width;
    return pathFromParts([
      mCmd(inner, y + height),
      aCmd(g.sideR, g.sideR, 0, 0, inner - g.bottomDx, y + height - g.bottomDy),
      lCmd(x + g.outerBottomDx, g.bottomArcY + g.outerBottomDy),
      aCmd(g.outerR, g.outerR, 0, 1, x, g.bottomArcY),
      lCmd(x, g.topArcY),
      aCmd(g.outerR, g.outerR, 0, 1, x + g.outerTopDx, g.topArcY - g.outerTopDy),
      lCmd(inner - g.topDx, y + g.topDy),
      aCmd(g.sideR, g.sideR, 0, 0, inner, y),
      lCmd(inner, y + height),
      'Z',
    ]);
  }

  const inner = x;
  return pathFromParts([
    mCmd(inner, y + height),
    lCmd(inner, y),
    aCmd(g.sideR, g.sideR, 0, 0, inner + g.topDx, y + g.topDy),
    lCmd(x + width - g.outerTopDx, g.topArcY - g.outerTopDy),
    aCmd(g.outerR, g.outerR, 0, 1, x + width, g.topArcY),
    lCmd(x + width, g.bottomArcY),
    aCmd(g.outerR, g.outerR, 0, 1, x + width - g.outerBottomDx, g.bottomArcY + g.outerBottomDy),
    lCmd(inner + g.bottomDx, y + height - g.bottomDy),
    aCmd(g.sideR, g.sideR, 0, 0, inner, y + height),
    'Z',
  ]);
}

function mailerTopEarPath(face: MailerPanelBox, side: 'left' | 'right', radius: number): string {
  const [x, y, width, height] = face;
  if (side === 'left') {
    return pathFromParts([
      mCmd(x + width, y + height),
      lCmd(x + radius, y + height),
      aCmd(radius, radius, 0, 1, x, y + height - radius),
      aCmd(width, height - radius, 0, 1, x + width, y),
      lCmd(x + width, y + height),
      'Z',
    ]);
  }

  return pathFromParts([
    mCmd(x, y + height),
    lCmd(x, y),
    aCmd(width, height - radius, 0, 1, x + width, y + height - radius),
    aCmd(radius, radius, 0, 1, x + width - radius, y + height),
    lCmd(x, y + height),
    'Z',
  ]);
}

function mailerTopPanelPath(
  box: MailerPanelBox,
  fBox: MailerPanelBox,
  bevel: number,
  cornerR: number,
) {
  const [x, y, width] = box;
  const [fx, fy, fw] = fBox;
  return pathFromParts([
    mCmd(x, y + bevel),
    lCmd(x + bevel, y),
    lCmd(x + width - bevel, y),
    lCmd(x + width, y + bevel),
    lCmd(x + width, fy - cornerR),
    lCmd(fx + fw + cornerR, fy - cornerR),
    aCmd(cornerR, cornerR, 0, 0, fx + fw, fy),
    lCmd(fx, fy),
    aCmd(cornerR, cornerR, 0, 0, fx - cornerR, fy - cornerR),
    lCmd(x, fy - cornerR),
    lCmd(x, y + bevel),
    'Z',
  ]);
}

function mailerFrontBottomPath(
  box: MailerPanelBox,
  fBox: MailerPanelBox,
  thickness: number,
  _bevel: number,
  cornerR: number,
): string {
  const [x, y, width, height] = box;
  const [fx, fy, fw, fh] = fBox;
  const topY = y + cornerR;
  const bottomY = y + height;
  return pathFromParts([
    mCmd(x, bottomY),
    aCmd(thickness, thickness, 0, 0, x + thickness, bottomY - thickness),
    lCmd(x + thickness, topY),
    lCmd(fx - cornerR, topY),
    aCmd(cornerR, cornerR, 0, 0, fx, fy + fh),
    lCmd(fx + fw, fy + fh),
    aCmd(cornerR, cornerR, 0, 0, fx + fw + cornerR, topY),
    lCmd(x + width - thickness, topY),
    lCmd(x + width - thickness, bottomY - thickness),
    aCmd(thickness, thickness, 0, 0, x + width, bottomY),
    lCmd(x, bottomY),
    'Z',
  ]);
}

function mailerLowerSideFlapPath(
  box: MailerPanelBox,
  hingeX: number,
  side: 'left' | 'right',
  thickness: number,
  cornerR: number,
): string {
  const [x, y, width, height] = box;
  const topY = y + cornerR;
  const bottomY = y + height;
  const tabR = mailerTabCornerRadius(thickness);
  const cutOffset = mailerTabCutOffset(thickness);
  const lip = mailerTabLipOffset(thickness);
  const preArc = mailerTabPreArcOffset(thickness);

  if (side === 'left') {
    return pathFromParts([
      mCmd(hingeX, bottomY - tabR),
      aCmd(tabR, tabR, 0, 0, hingeX - tabR, bottomY - cutOffset),
      lCmd(hingeX - lip, bottomY - cutOffset),
      lCmd(x, bottomY - cutOffset),
      lCmd(x, topY),
      lCmd(hingeX, topY),
      lCmd(hingeX, bottomY - tabR),
      'Z',
    ]);
  }

  return pathFromParts([
    mCmd(hingeX, bottomY - tabR),
    lCmd(hingeX, topY),
    lCmd(x + width, topY),
    lCmd(x + width, bottomY - cutOffset),
    lCmd(hingeX + lip, bottomY - cutOffset),
    lCmd(hingeX - preArc, bottomY - cutOffset),
    aCmd(tabR, tabR, 0, 0, hingeX, bottomY - tabR),
    'Z',
  ]);
}

function mailerHingedBottomPath(box: MailerPanelBox, slot: number, thickness: number): string {
  const [x, y, width, height] = box;
  const radius = mailerHingeBottomRadius(thickness);
  const leftInner = x + (thickness > 1 ? slot / 2 : 1.5);
  const rightInner = x + width - (thickness > 1 ? slot / 2 : 1.5);
  const bottomY = y + height;
  return pathFromParts([
    mCmd(x + width - radius, y),
    aCmd(radius, radius, 0, 0, rightInner, y + radius),
    lCmd(rightInner, bottomY),
    lCmd(leftInner, bottomY),
    lCmd(leftInner, y + radius),
    aCmd(radius, radius, 0, 0, x + radius, y),
    lCmd(x + width - radius, y),
    'Z',
  ]);
}

function mailerHingedBottomSidePath(
  box: MailerPanelBox,
  hingeX: number,
  side: 'left' | 'right',
  slot: number,
  cornerR: number,
): string {
  const [x, y, width, height] = box;
  const bottomY = y + height;
  const topY = y + cornerR + slot / 2;

  if (side === 'left') {
    return pathFromParts([
      mCmd(hingeX, bottomY),
      lCmd(x, bottomY),
      lCmd(x, topY),
      lCmd(hingeX - 3, topY),
      lCmd(hingeX - cornerR, topY),
      aCmd(cornerR, cornerR, 0, 0, hingeX, y + cornerR),
      lCmd(hingeX, bottomY),
      'Z',
    ]);
  }

  return pathFromParts([
    mCmd(hingeX, bottomY),
    lCmd(hingeX, y + cornerR),
    aCmd(cornerR, cornerR, 0, 0, hingeX + cornerR, topY),
    lCmd(hingeX + 3, topY),
    lCmd(x + width, topY),
    lCmd(x + width, bottomY),
    lCmd(hingeX, bottomY),
    'Z',
  ]);
}

function mailerBridgePath(box: MailerPanelBox, side: 'left' | 'right', thickness: number): string {
  const [x, y, width, height] = box;
  const offset = mailerBridgeYOffset(thickness);
  if (side === 'left') {
    return pathFromParts([
      mCmd(x, y + offset),
      lCmd(x + width, y),
      lCmd(x + width, y + height),
      lCmd(x, y + height - offset),
      lCmd(x, y + offset),
      'Z',
    ]);
  }
  return pathFromParts([
    mCmd(x + width, y + offset),
    lCmd(x + width, y + height - offset),
    lCmd(x, y + height),
    lCmd(x, y),
    lCmd(x + width, y + offset),
    'Z',
  ]);
}

function mailerNotchMeasurements(
  slot: number,
  thickness: number,
  slotY1: number,
  slotY2: number,
  slotLen: number,
) {
  const innerMargin = slot / 2 - 0.5;
  const outerMargin = mailerNotchOuterMargin(thickness);
  return {
    depth: mailerSideNotchDepth(slot, thickness),
    y1Top: slotY1 - innerMargin,
    y1OuterTop: slotY1 - outerMargin,
    y1OuterBottom: slotY1 + slotLen + outerMargin,
    y1Bottom: slotY1 + slotLen + innerMargin,
    y2Top: slotY2 - innerMargin,
    y2OuterTop: slotY2 - outerMargin,
    y2OuterBottom: slotY2 + slotLen + outerMargin,
    y2Bottom: slotY2 + slotLen + innerMargin,
  };
}

function mailerSideNotchedPath(
  box: MailerPanelBox,
  side: 'left' | 'right',
  slot: number,
  thickness: number,
  slotY1: number,
  slotY2: number,
  slotLen: number,
  totalX: number,
): string {
  const [x, y, width, height] = box;
  const bottomY = y + height;
  const n = mailerNotchMeasurements(slot, thickness, slotY1, slotY2, slotLen);
  if (side === 'left') {
    return pathFromParts([
      mCmd(x + width, bottomY),
      lCmd(x + n.depth, bottomY),
      lCmd(x + n.depth, n.y2Bottom),
      lCmd(x, n.y2OuterBottom),
      lCmd(x, n.y2OuterTop),
      lCmd(x + n.depth, n.y2Top),
      lCmd(x + n.depth, n.y1Bottom),
      lCmd(x, n.y1OuterBottom),
      lCmd(x, n.y1OuterTop),
      lCmd(x + n.depth, n.y1Top),
      lCmd(x + n.depth, y),
      lCmd(x + width, y),
      lCmd(x + width, bottomY),
      'Z',
    ]);
  }

  return pathFromParts([
    mCmd(x + slot, bottomY),
    lCmd(x + slot, y),
    lCmd(totalX - n.depth, y),
    lCmd(totalX - n.depth, n.y1Top),
    lCmd(totalX, n.y1OuterTop),
    lCmd(totalX, n.y1OuterBottom),
    lCmd(totalX - n.depth, n.y1Bottom),
    lCmd(totalX - n.depth, n.y2Top),
    lCmd(totalX, n.y2OuterTop),
    lCmd(totalX, n.y2OuterBottom),
    lCmd(totalX - n.depth, n.y2Bottom),
    lCmd(totalX - n.depth, bottomY),
    lCmd(x + slot, bottomY),
    'Z',
  ]);
}

function mailerHPanelPath(
  box: MailerPanelBox,
  slot: number,
  slotY1: number,
  slotY2: number,
  slotLen: number,
) {
  const [x, y, width, height] = box;
  const r = slot / 2;
  const right = x + width;
  const bottom = y + height;
  return pathFromParts([
    mCmd(x, y),
    lCmd(right, y),
    lCmd(right, slotY1),
    aCmd(r, r, 0, 0, right - r, slotY1 - r),
    lCmd(right - r, slotY1 - r),
    aCmd(r, r, 0, 0, right - slot, slotY1),
    lCmd(right - slot, slotY1 + slotLen),
    aCmd(r, r, 0, 0, right - r, slotY1 + slotLen + r),
    lCmd(right - r, slotY1 + slotLen + r),
    aCmd(r, r, 0, 0, right, slotY1 + slotLen),
    lCmd(right, slotY2),
    aCmd(r, r, 0, 0, right - r, slotY2 - r),
    lCmd(right - r, slotY2 - r),
    aCmd(r, r, 0, 0, right - slot, slotY2),
    lCmd(right - slot, slotY2 + slotLen),
    aCmd(r, r, 0, 0, right - r, slotY2 + slotLen + r),
    lCmd(right - r, slotY2 + slotLen + r),
    aCmd(r, r, 0, 0, right, slotY2 + slotLen),
    lCmd(right, bottom),
    lCmd(x, bottom),
    lCmd(x, slotY2 + slotLen),
    aCmd(r, r, 0, 0, x + r, slotY2 + slotLen + r),
    lCmd(x + r, slotY2 + slotLen + r),
    aCmd(r, r, 0, 0, x + slot, slotY2 + slotLen),
    lCmd(x + slot, slotY2),
    aCmd(r, r, 0, 0, x + r, slotY2 - r),
    lCmd(x + r, slotY2 - r),
    aCmd(r, r, 0, 0, x, slotY2),
    lCmd(x, slotY1 + slotLen),
    aCmd(r, r, 0, 0, x + r, slotY1 + slotLen + r),
    lCmd(x + r, slotY1 + slotLen + r),
    aCmd(r, r, 0, 0, x + slot, slotY1 + slotLen),
    lCmd(x + slot, slotY1),
    aCmd(r, r, 0, 0, x + r, slotY1 - r),
    lCmd(x + r, slotY1 - r),
    aCmd(r, r, 0, 0, x, slotY1),
    lCmd(x, y),
    'Z',
  ]);
}

type MailerPanelBoxMap = Record<MailerTemplateFaceName, MailerPanelBox>;

function mailerBuildCutPath(
  boxes: MailerPanelBoxMap,
  slot: number,
  thickness: number,
  topBevel: number,
  cornerR: number,
  topEarR: number,
  slotY1: number,
  slotY2: number,
  slotLen: number,
  totalX: number,
): string {
  const f = boxes.F;
  const fl = boxes.FL;
  const fr = boxes.FR;
  const ft = boxes.FT;
  const ftl = boxes.FTL;
  const ftr = boxes.FTR;
  const fb = boxes.FB;
  const fbl = boxes.FBL;
  const fbr = boxes.FBR;
  const hb = boxes.HB;
  const hbl = boxes.HBL;
  const hbr = boxes.HBR;
  const hPanel = boxes.H;
  const lPanel = boxes.L;
  const rPanel = boxes.R;
  const hl = boxes.HL;
  const hr = boxes.HR;

  const [fx, fy, fw, fh] = f;
  const [flx, fly, , flh] = fl;
  const [frx, fry, frw, frh] = fr;
  const [ftx, fty, ftw, fth] = ft;
  const [ftlx, ftly, ftlw, ftlh] = ftl;
  const [ftrx, ftry, ftrw, ftrh] = ftr;
  const [, fby, , fbh] = fb;
  const [fblx] = fbl;
  const [fbrx] = fbr;
  const [, hby, , hbh] = hb;
  const [hblx, , hblw] = hbl;
  const [hbrx, , hbrw] = hbr;
  const [hx, hy, hw, hh] = hPanel;
  const [lx, ly, , lh] = lPanel;
  const [rx, ry, rw, rh] = rPanel;
  const [hlx, hly, hlw, hlh] = hl;
  const [hrx, hry, , hrh] = hr;

  const right = hx + hw;
  const hbSlotLeft = hblx + hblw;
  const hbSlotRight = hbrx;
  const bottomY = hy + hh;
  const fbBottom = fby + fbh;
  const fbTop = fby + cornerR;
  const n = mailerNotchMeasurements(slot, thickness, slotY1, slotY2, slotLen);
  const frg = mailerSideFlapGeometry(fr, thickness);
  const flg = mailerSideFlapGeometry(fl, thickness);
  const tabR = mailerTabCornerRadius(thickness);
  const hbR = mailerHingeBottomRadius(thickness);
  const hbEdge = mailerHingeBottomEdgeOffset(thickness);
  const hbLip = mailerHingeBottomOuterLip(thickness);
  const cutOffset = mailerTabCutOffset(thickness);
  const lip = mailerTabLipOffset(thickness);
  const preArc = mailerTabPreArcOffset(thickness);
  const hFaceOffset = mailerHFaceTransitionOffset(thickness);
  const thinTangentY = thickness <= 1 ? 1.0885621722339 : 0;
  const thinHbTangent = thickness <= 1 ? 0.9114378277661 : 0;

  return pathFromParts([
    mCmd(ftx, fty + topBevel),
    lCmd(ftx + topBevel, fty),
    lCmd(ftx + ftw - topBevel, fty),
    lCmd(ftx + ftw, fty + topBevel),
    aCmd(ftrw, ftrh - topEarR, 0, 1, ftrx + ftrw, ftry + ftrh - topEarR),
    aCmd(topEarR, topEarR, 0, 1, ftrx + ftrw - topEarR, ftry + ftrh),
    lCmd(ftx + ftw, fty + fth - cornerR),
    lCmd(fx + fw + cornerR, fty + fth - cornerR),
    aCmd(cornerR, cornerR, 0, 0, fx + fw, fy),
    aCmd(frg.sideR, frg.sideR, 0, 0, frx + frg.topDx, fry + frg.topDy),
    lCmd(frx + frw - frg.outerTopDx, frg.topArcY - frg.outerTopDy),
    aCmd(frg.outerR, frg.outerR, 0, 1, frx + frw, frg.topArcY),
    lCmd(frx + frw, frg.bottomArcY),
    aCmd(
      frg.outerR,
      frg.outerR,
      0,
      1,
      frx + frw - frg.outerBottomDx,
      frg.bottomArcY + frg.outerBottomDy,
    ),
    lCmd(frx + frg.bottomDx, fry + frh - frg.bottomDy),
    aCmd(frg.sideR, frg.sideR, 0, 0, fx + fw, fy + fh),
    aCmd(cornerR, cornerR, 0, 0, fx + fw + cornerR, fy + fh + cornerR),
    lCmd(fbrx, fbTop),
    lCmd(fbrx + boxes.FBR[2], fbTop),
    lCmd(fbrx + boxes.FBR[2], fbBottom - cutOffset),
    lCmd(right + lip, fbBottom - cutOffset),
    lCmd(right - preArc, fbBottom - cutOffset + thinTangentY),
    aCmd(tabR, tabR, 0, 0, fbrx, fbBottom - tabR),
    aCmd(tabR, tabR, 0, 0, right - hFaceOffset, hy),
    lCmd(rx + rw, ry),
    lCmd(hrx + slot, hry),
    lCmd(totalX - n.depth, hry),
    lCmd(totalX - n.depth, n.y1Top),
    lCmd(totalX, n.y1OuterTop),
    lCmd(totalX, n.y1OuterBottom),
    lCmd(totalX - n.depth, n.y1Bottom),
    lCmd(totalX - n.depth, n.y2Top),
    lCmd(totalX, n.y2OuterTop),
    lCmd(totalX, n.y2OuterBottom),
    lCmd(totalX - n.depth, n.y2Bottom),
    lCmd(totalX - n.depth, hry + hrh),
    lCmd(hrx + slot, hry + hrh),
    lCmd(rx + rw, ry + rh),
    lCmd(right, bottomY),
    lCmd(right - hbEdge, bottomY),
    aCmd(hbR, hbR, 0, 0, hbSlotRight, bottomY + hbR),
    aCmd(
      hbR,
      hbR,
      0,
      0,
      right - (thinHbTangent || hbEdge),
      bottomY + (thickness <= 1 ? tabR + thinHbTangent : cutOffset),
    ),
    lCmd(right + hbLip, bottomY + cutOffset),
    lCmd(hbrx + hbrw, bottomY + cutOffset),
    lCmd(hbrx + hbrw, hby + hbh),
    lCmd(hbrx, hby + hbh),
    lCmd(hblx, hby + hbh),
    lCmd(hblx, bottomY + cutOffset),
    lCmd(hx - hbLip, bottomY + cutOffset),
    lCmd(
      hx + (thinHbTangent || hbEdge),
      bottomY + (thickness <= 1 ? tabR + thinHbTangent : cutOffset),
    ),
    aCmd(hbR, hbR, 0, 0, hbSlotLeft, bottomY + hbR),
    aCmd(hbR, hbR, 0, 0, hx + hbEdge, bottomY),
    lCmd(lx, ly + lh),
    lCmd(hlx + hlw, hly + hlh),
    lCmd(hlx + n.depth, hly + hlh),
    lCmd(hlx + n.depth, n.y2Bottom),
    lCmd(hlx, n.y2OuterBottom),
    lCmd(hlx, n.y2OuterTop),
    lCmd(hlx + n.depth, n.y2Top),
    lCmd(hlx + n.depth, n.y1Bottom),
    lCmd(hlx, n.y1OuterBottom),
    lCmd(hlx, n.y1OuterTop),
    lCmd(hlx + n.depth, n.y1Top),
    lCmd(hlx + n.depth, hly),
    lCmd(hlx + hlw, hly),
    lCmd(lx, ly),
    lCmd(hx, hy),
    lCmd(hx + hFaceOffset, hy),
    aCmd(tabR, tabR, 0, 0, hx + thickness, fbBottom - tabR),
    aCmd(tabR, tabR, 0, 0, hx + preArc, fbBottom - cutOffset + thinTangentY),
    lCmd(hx - lip, fbBottom - cutOffset),
    lCmd(fblx, fbBottom - cutOffset),
    lCmd(fblx, fbTop),
    lCmd(hx + thickness, fbTop),
    lCmd(fx - cornerR, fbTop),
    aCmd(cornerR, cornerR, 0, 0, fx, fy + fh),
    aCmd(flg.sideR, flg.sideR, 0, 0, fx - flg.bottomDx, fly + flh - flg.bottomDy),
    lCmd(flx + flg.outerBottomDx, flg.bottomArcY + flg.outerBottomDy),
    aCmd(flg.outerR, flg.outerR, 0, 1, flx, flg.bottomArcY),
    lCmd(flx, flg.topArcY),
    aCmd(flg.outerR, flg.outerR, 0, 1, flx + flg.outerTopDx, flg.topArcY - flg.outerTopDy),
    lCmd(fx - flg.topDx, fly + flg.topDy),
    aCmd(flg.sideR, flg.sideR, 0, 0, fx, fy),
    aCmd(cornerR, cornerR, 0, 0, fx - cornerR, fty + fth - cornerR),
    lCmd(ftx, fty + fth - cornerR),
    lCmd(ftlx + topEarR, ftly + ftlh),
    aCmd(topEarR, topEarR, 0, 1, ftlx, ftly + ftlh - topEarR),
    aCmd(ftlw, ftlh - topEarR, 0, 1, ftx, fty + topBevel),
    'Z',
  ]);
}

const MAILER_TEMPLATE_BOUNDS = rectBounds(0, 0, 693.5, 752.5);

const MAILER_TEMPLATE_FACE_ID_MAP: Record<MailerTemplateFaceName, MailerDielineFaceId> = {
  FT: 'frontOuterPanel',
  FTL: 'insertEarLeft',
  FTR: 'insertEarRight',
  FL: 'closurePanelLeft',
  F: 'topLid',
  FR: 'closurePanelRight',
  FBL: 'backDustFlapLeft',
  FB: 'backPanel',
  FBR: 'backDustFlapRight',
  HL: 'outerSideLeft',
  LL: 'wideBorderLeft',
  L: 'leftPanel',
  H: 'bottomPanel',
  R: 'rightPanel',
  RR: 'wideBorderRight',
  HR: 'outerSideRight',
  HBL: 'frontDustFlapLeft',
  HB: 'frontPanel',
  HBR: 'frontDustFlapRight',
};

const MAILER_TEMPLATE_FACES: readonly MailerTemplateFace[] = [
  {
    name: 'FT',
    label: 'Front Panel — Outer',
    path: 'M161,3 L164,0 L529.5,0 L532.5,3 L532.5,71.5 L528.5,71.5 A2,2 0 0 0 526.5,73.5 L167,73.5 A2,2 0 0 0 165,71.5 L161,71.5 L161,3 Z',
    bounds: rectBounds(161, 0, 532.5, 73.5),
  },
  {
    name: 'FTL',
    label: 'Insert Ear — Left',
    path: 'M161,71.5 L116,71.5 A16,16 0 0 1 100,55.5 A61,52.5 0 0 1 161,3 L161,71.5 Z',
    bounds: rectBounds(100, 3, 161, 71.5),
  },
  {
    name: 'FTR',
    label: 'Insert Ear — Right',
    path: 'M532.5,71.5 L532.5,3 A61,52.5 0 0 1 593.5,55.5 A16,16 0 0 1 577.5,71.5 L532.5,71.5 Z',
    bounds: rectBounds(532.5, 3, 593.5, 71.5),
  },
  {
    name: 'FL',
    label: 'Closure Panel — Left',
    path: 'M167,342.5 A3,3 0 0 0 164.97670446337148,339.66344427320206 L106.61647768314265,319.56840667492224 A15,15 0 0 1 96.5,305.3856280409325 L96.5,111.76363720354203 A15,15 0 0 1 106.36969785011497,97.66824789175341 L165.026060429977,76.31907786235772 A3,3 0 0 0 167,73.5 L167,342.5 Z',
    bounds: rectBounds(96.5, 73.5, 167, 342.5),
  },
  {
    name: 'F',
    label: 'Top Lid',
    path: 'M167,73.5 L526.5,73.5 L526.5,342.5 L167,342.5 L167,73.5 Z',
    bounds: rectBounds(167, 73.5, 526.5, 342.5),
  },
  {
    name: 'FR',
    label: 'Closure Panel — Right',
    path: 'M526.5,342.5 L526.5,73.5 A3,3 0 0 0 528.473939570023,76.31907786235772 L587.1303021498851,97.66824789175341 A15,15 0 0 1 597,111.76363720354203 L597,305.3856280409325 A15,15 0 0 1 586.8835223168574,319.56840667492224 L528.5232955366286,339.66344427320206 A3,3 0 0 0 526.5,342.5 Z',
    bounds: rectBounds(526.5, 73.5, 597, 342.5),
  },
  {
    name: 'FBL',
    label: 'Back Dust Flap — Left',
    path: 'M161,413.75 L161,344.5 L55,344.5 L55,411.5 L156.5,411.5 L158.75,411.5 A2.25,2.25 0 0 0 161,413.75 Z',
    bounds: rectBounds(55, 344.5, 161, 413.75),
  },
  {
    name: 'FB',
    label: 'Back Panel',
    path: 'M158.75,416 A2.25,2.25 0 0 0 161,413.75 L161,344.5 L165,344.5 A2,2 0 0 0 167,342.5 L526.5,342.5 A2,2 0 0 0 528.5,344.5 L532.5,344.5 L532.5,413.75 A2.25,2.25 0 0 0 534.75,416 L158.75,416 Z',
    bounds: rectBounds(158.75, 342.5, 534.75, 416),
  },
  {
    name: 'FBR',
    label: 'Back Dust Flap — Right',
    path: 'M532.5,413.75 L532.5,344.5 L638.5,344.5 L638.5,411.5 L537,411.5 L534.75,411.5 A2.25,2.25 0 0 0 532.5,413.75 Z',
    bounds: rectBounds(532.5, 344.5, 638.5, 413.75),
  },
  {
    name: 'HL',
    label: 'Outer Side — Left',
    path: 'M75.5,680 L6.5,680 L6.5,647 L0,644 L0,600.5 L6.5,597.5 L6.5,500.5 L0,497.5 L0,454 L6.5,451 L6.5,418 L75.5,418 L75.5,680 Z',
    bounds: rectBounds(0, 418, 75.5, 680),
  },
  {
    name: 'LL',
    label: 'Wide Border — Left',
    path: 'M75.5,418 L84.5,416 L84.5,682 L75.5,680 L75.5,418 Z',
    bounds: rectBounds(75.5, 416, 84.5, 682),
  },
  {
    name: 'L',
    label: 'Left Panel',
    path: 'M84.5,416 L158,416 L158,682 L84.5,682 L84.5,416 Z',
    bounds: rectBounds(84.5, 416, 158, 682),
  },
  {
    name: 'H',
    label: 'Bottom Panel',
    path: 'M158,416 L535.5,416 L535.5,455.5 A4.5,4.5 0 0 0 531,451 L531,451 A4.5,4.5 0 0 0 526.5,455.5 L526.5,496 A4.5,4.5 0 0 0 531,500.5 L531,500.5 A4.5,4.5 0 0 0 535.5,496 L535.5,602 A4.5,4.5 0 0 0 531,597.5 L531,597.5 A4.5,4.5 0 0 0 526.5,602 L526.5,642.5 A4.5,4.5 0 0 0 531,647 L531,647 A4.5,4.5 0 0 0 535.5,642.5 L535.5,682 L158,682 L158,642.5 A4.5,4.5 0 0 0 162.5,647 L162.5,647 A4.5,4.5 0 0 0 167,642.5 L167,602 A4.5,4.5 0 0 0 162.5,597.5 L162.5,597.5 A4.5,4.5 0 0 0 158,602 L158,496 A4.5,4.5 0 0 0 162.5,500.5 L162.5,500.5 A4.5,4.5 0 0 0 167,496 L167,455.5 A4.5,4.5 0 0 0 162.5,451 L162.5,451 A4.5,4.5 0 0 0 158,455.5 L158,416 Z',
    bounds: rectBounds(158, 416, 535.5, 682),
  },
  {
    name: 'R',
    label: 'Right Panel',
    path: 'M535.5,416 L609,416 L609,682 L535.5,682 L535.5,416 Z',
    bounds: rectBounds(535.5, 416, 609, 682),
  },
  {
    name: 'RR',
    label: 'Wide Border — Right',
    path: 'M618,418 L618,680 L609,682 L609,416 L618,418 Z',
    bounds: rectBounds(609, 416, 618, 682),
  },
  {
    name: 'HR',
    label: 'Outer Side — Right',
    path: 'M618,680 L618,418 L687,418 L687,451 L693.5,454 L693.5,497.5 L687,500.5 L687,597.5 L693.5,600.5 L693.5,644 L687,647 L687,680 L618,680 Z',
    bounds: rectBounds(618, 418, 693.5, 680),
  },
  {
    name: 'HBL',
    label: 'Front Dust Flap — Left',
    path: 'M162.5,752.5 L162.5,684.25 A2.25,2.25 0 0 0 160.25,686.5 L158,686.5 L56.5,686.5 L56.5,752.5 L162.5,752.5 Z',
    bounds: rectBounds(56.5, 684.25, 162.5, 752.5),
  },
  {
    name: 'HB',
    label: 'Front Panel',
    path: 'M533.25,682 A2.25,2.25 0 0 0 531,684.25 L531,752.5 L162.5,752.5 L162.5,684.25 A2.25,2.25 0 0 0 160.25,682 L533.25,682 Z',
    bounds: rectBounds(160.25, 682, 533.25, 752.5),
  },
  {
    name: 'HBR',
    label: 'Front Dust Flap — Right',
    path: 'M531,752.5 L531,684.25 A2.25,2.25 0 0 0 533.25,686.5 L535.5,686.5 L637,686.5 L637,752.5 L531,752.5 Z',
    bounds: rectBounds(531, 684.25, 637, 752.5),
  },
] as const;

const MAILER_TEMPLATE: MailerTemplate = {
  totalX: 693.5,
  totalY: 752.5,
  knifeSize: {
    L: 377.5,
    W: 266,
    H: 73.5,
  },
  openParams: [],
  faces: MAILER_TEMPLATE_FACES,
  cuts: [
    {
      name: 'outerCut',
      path: 'M161,3 L164,0 L529.5,0 L532.5,3 A61,52.5 0 0 1 593.5,55.5 A16,16 0 0 1 577.5,71.5 L532.5,71.5 L528.5,71.5 A2,2 0 0 0 526.5,73.5 A3,3 0 0 0 528.473939570023,76.31907786235772 L587.1303021498851,97.66824789175341 A15,15 0 0 1 597,111.76363720354203 L597,305.3856280409325 A15,15 0 0 1 586.8835223168574,319.56840667492224 L528.5232955366286,339.66344427320206 A3,3 0 0 0 526.5,342.5 A2,2 0 0 0 528.5,344.5 L532.5,344.5 L638.5,344.5 L638.5,411.5 L537,411.5 L534.75,411.5 A2.25,2.25 0 0 0 532.5,413.75 A2.25,2.25 0 0 0 534.75,416 L609,416 L618,418 L687,418 L687,470 L693.5,473 L693.5,519 L687,522 L687,576 L693.5,579 L693.5,625 L687,628 L687,680 L618,680 L609,682 L535.5,682 L533.25,682 A2.25,2.25 0 0 0 531,684.25 A2.25,2.25 0 0 0 533.25,686.5 L535.5,686.5 L637,686.5 L637,752.5 L531,752.5 L56.5,752.5 L56.5,686.5 L158,686.5 L160.25,686.5 A2.25,2.25 0 0 0 162.5,684.25 A2.25,2.25 0 0 0 160.25,682 L84.5,682 L75.5,680 L6.5,680 L6.5,628 L0,625 L0,579 L6.5,576 L6.5,522 L0,519 L0,473 L6.5,470 L6.5,418 L75.5,418 L84.5,416 L158,416 L158.75,416 A2.25,2.25 0 0 0 161,413.75 A2.25,2.25 0 0 0 158.75,411.5 L156.5,411.5 L55,411.5 L55,344.5 L161,344.5 L165,344.5 A2,2 0 0 0 167,342.5 A3,3 0 0 0 164.97670446337148,339.66344427320206 L106.61647768314265,319.56840667492224 A15,15 0 0 1 96.5,305.3856280409325 L96.5,111.76363720354203 A15,15 0 0 1 106.36969785011497,97.66824789175341 L165.026060429977,76.31907786235772 A3,3 0 0 0 167,73.5 A2,2 0 0 0 165,71.5 L161,71.5 L116,71.5 A16,16 0 0 1 100,55.5 A61,52.5 0 0 1 161,3 Z',
      bounds: MAILER_TEMPLATE_BOUNDS,
    },
  ],
  holes: [
    {
      name: 'slotTopLeft',
      path: 'M158,455.5 A4.5,4.5 0 0 1 162.5,451 L162.5,451 A4.5,4.5 0 0 1 167,455.5 L167,496 A4.5,4.5 0 0 1 162.5,500.5 L162.5,500.5 A4.5,4.5 0 0 1 158,496 L158,455.5 Z',
      bounds: rectBounds(158, 451, 167, 500.5),
    },
    {
      name: 'slotTopRight',
      path: 'M535.5,455.5 A4.5,4.5 0 0 0 531,451 L531,451 A4.5,4.5 0 0 0 526.5,455.5 L526.5,496 A4.5,4.5 0 0 0 531,500.5 L531,500.5 A4.5,4.5 0 0 0 535.5,496 L535.5,455.5 Z',
      bounds: rectBounds(526.5, 451, 535.5, 500.5),
    },
    {
      name: 'slotBottomLeft',
      path: 'M158,602 A4.5,4.5 0 0 1 162.5,597.5 L162.5,597.5 A4.5,4.5 0 0 1 167,602 L167,642.5 A4.5,4.5 0 0 1 162.5,647 L162.5,647 A4.5,4.5 0 0 1 158,642.5 L158,602 Z',
      bounds: rectBounds(158, 597.5, 167, 647),
    },
    {
      name: 'slotBottomRight',
      path: 'M535.5,602 A4.5,4.5 0 0 0 531,597.5 L531,597.5 A4.5,4.5 0 0 0 526.5,602 L526.5,642.5 A4.5,4.5 0 0 0 531,647 L531,647 A4.5,4.5 0 0 0 535.5,642.5 L535.5,602 Z',
      bounds: rectBounds(526.5, 597.5, 535.5, 647),
    },
  ],
  bleeds: [
    {
      name: 'outerBleed',
      path: 'M108.5,77.5 L146.90996,77.5 L106.15959,92.331917 Q100.233917,94.488693 96.616959,99.654251 Q93.000008,104.819801 93,111.12577 L93,303.93509 Q93.000008,310.33719 96.71769,315.54919 Q100.435371,320.7612 106.48864,322.84549 L146.14426,336.5 L70.5,336.5 L70.5,406 L6.5,406 L6.5,438.80084 L0,441.80084 L0,491.69916 L6.5,494.69916 L6.5,585.30084 L0,588.30084 L0,638.19916 L6.5,641.19916 L6.5,674 L72,674 L72,742.5 L587.5,742.5 L587.5,674 L653,674 L653,641.19916 L659.5,638.19916 L659.5,588.30084 L653,585.30084 L653,494.69916 L659.5,491.69916 L659.5,441.80084 L653,438.80084 L653,406 L589,406 L589,336.5 L513.35577,336.5 L553.01135,322.84549 Q559.06476,320.76117 562.78241,315.54916 Q566.50006,310.33716 566.5,303.93509 L566.5,111.12577 Q566.5,104.819794 562.88306,99.654259 Q559.26611,94.488708 553.34039,92.331917 L512.59006,77.5 L551,77.5 Q559.2843,77.5 565.14215,71.642136 Q571,65.784286 571,57.500008 Q571,34.530945 550.15247,18.531652 Q530.66339,3.5748957 503.59235,3.0212795 L500.57108,0.0000004999999996257998 L158.92894,0.0000004999999996257998 L155.90765,3.0212808 Q128.83662,3.5749131 109.34751,18.531671 Q88.499992,34.53093 88.5,57.500004 Q88.500008,65.784275 94.357864,71.642136 Q100.215729,77.5 108.5,77.5 Z',
      bounds: rectBounds(0, 0, 659.5, 742.5),
    },
  ],
  folds: [
    { name: 'F_FT', line: [167, 73.5, 526.5, 73.5] },
    { name: 'F_FR', line: [526.5, 73.5, 526.5, 342.5] },
    { name: 'FB_F', line: [526.5, 342.5, 167, 342.5] },
    { name: 'F_FL', line: [167, 342.5, 167, 73.5] },
    { name: 'FT_FTR', line: [532.5, 3, 532.5, 71.5] },
    { name: 'FT_FTL', line: [161, 71.5, 161, 3] },
    { name: 'FB_FBL', line: [161, 413.75, 161, 344.5] },
    { name: 'FB_FBR', line: [532.5, 344.5, 532.5, 413.75] },
    { name: 'H_FB', line: [534.75, 416, 158.75, 416] },
    { name: 'H_HB', line: [160.25, 682, 533.25, 682] },
    { name: 'HB_HBL', line: [162.5, 684.25, 162.5, 752.5] },
    { name: 'HB_HBR', line: [531, 752.5, 531, 684.25] },
    { name: 'LL_HL', line: [75.5, 680, 75.5, 418] },
    { name: 'RR_HR', line: [618, 418, 618, 680] },
    { name: 'L_LL', line: [84.5, 682, 84.5, 416] },
    { name: 'R_RR', line: [609, 416, 609, 682] },
    { name: 'H_R', line: [535.5, 416, 535.5, 455.5] },
    { name: 'slotGuideRightTop', line: [535.5, 496, 535.5, 602] },
    { name: 'slotGuideRightBottom', line: [535.5, 642.5, 535.5, 682] },
    { name: 'H_L', line: [158, 682, 158, 642.5] },
    { name: 'slotGuideLeftBottom', line: [158, 602, 158, 496] },
    { name: 'slotGuideLeftTop', line: [158, 455.5, 158, 416] },
  ],
};

function unionBounds(boundsList: readonly MailerFaceLocalBounds[]): MailerFaceLocalBounds {
  return boundsList.reduce<MailerFaceLocalBounds>(
    (acc, bounds) => ({
      minX: Math.min(acc.minX, bounds.minX),
      minY: Math.min(acc.minY, bounds.minY),
      maxX: Math.max(acc.maxX, bounds.maxX),
      maxY: Math.max(acc.maxY, bounds.maxY),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    },
  );
}

function boundsFromPoints(points: readonly Point[]): MailerFaceLocalBounds {
  return points.reduce<MailerFaceLocalBounds>(
    (acc, point) => ({
      minX: Math.min(acc.minX, point.x),
      minY: Math.min(acc.minY, point.y),
      maxX: Math.max(acc.maxX, point.x),
      maxY: Math.max(acc.maxY, point.y),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    },
  );
}

function dedupeSequentialPoints(points: readonly Point[], epsilon = 0.01): Point[] {
  const deduped: Point[] = [];

  for (const point of points) {
    const previous = deduped[deduped.length - 1];
    if (
      previous &&
      Math.abs(previous.x - point.x) <= epsilon &&
      Math.abs(previous.y - point.y) <= epsilon
    ) {
      continue;
    }
    deduped.push(point);
  }

  if (deduped.length > 1) {
    const first = deduped[0]!;
    const last = deduped[deduped.length - 1]!;
    if (Math.abs(first.x - last.x) <= epsilon && Math.abs(first.y - last.y) <= epsilon) {
      deduped.pop();
    }
  }

  return deduped;
}

function tokenizePath(path: string): string[] {
  return path.match(/[MLQAZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
}

function parsePath(path: string): ParsedSegment[] {
  const tokens = tokenizePath(path);
  const segments: ParsedSegment[] = [];
  let index = 0;
  while (index < tokens.length) {
    const command = tokens[index++] as PathCommand;
    switch (command) {
      case 'M':
      case 'L':
        segments.push({
          command,
          values: [Number(tokens[index++]), Number(tokens[index++])],
        });
        break;
      case 'Q':
        segments.push({
          command,
          values: [
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
          ],
        });
        break;
      case 'A':
        segments.push({
          command,
          values: [
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
          ],
        });
        break;
      case 'Z':
        segments.push({ command, values: [] });
        break;
      default:
        throw new Error(`Unsupported path command: ${command as string}`);
    }
  }
  return segments;
}

function serializePath(segments: readonly ParsedSegment[]): string {
  return segments
    .map((segment) => {
      switch (segment.command) {
        case 'M':
        case 'L':
          return `${segment.command}${round(segment.values[0])},${round(segment.values[1])}`;
        case 'Q':
          return `Q${round(segment.values[0])},${round(segment.values[1])} ${round(segment.values[2])},${round(segment.values[3])}`;
        case 'A':
          return `A${round(segment.values[0])},${round(segment.values[1])} ${round(segment.values[2])} ${segment.values[3]},${segment.values[4]} ${round(segment.values[5])},${round(segment.values[6])}`;
        case 'Z':
          return 'Z';
      }
    })
    .join(' ');
}

type MutablePathSegment = {
  command: 'L' | 'Q' | 'A';
  start: Point;
  end: Point;
  control?: Point;
  rx?: number;
  ry?: number;
  angle?: number;
  largeArc?: number;
  sweep?: number;
  suppress?: boolean;
};

function pathToMutableSegments(path: string): MutablePathSegment[] {
  const parsed = parsePath(path);
  const segments: MutablePathSegment[] = [];
  let current: Point | null = null;
  let subpathStart: Point | null = null;

  for (const segment of parsed) {
    switch (segment.command) {
      case 'M':
        current = { x: segment.values[0], y: segment.values[1] };
        subpathStart = current;
        break;
      case 'L': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[0], y: segment.values[1] };
        segments.push({ command: 'L', start: current, end });
        current = end;
        break;
      }
      case 'Q': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[2], y: segment.values[3] };
        segments.push({
          command: 'Q',
          start: current,
          control: { x: segment.values[0], y: segment.values[1] },
          end,
        });
        current = end;
        break;
      }
      case 'A': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[5], y: segment.values[6] };
        segments.push({
          command: 'A',
          start: current,
          end,
          rx: segment.values[0],
          ry: segment.values[1],
          angle: segment.values[2],
          largeArc: segment.values[3],
          sweep: segment.values[4],
        });
        current = end;
        break;
      }
      case 'Z':
        if (current && subpathStart && !pointsAlmostEqual(current, subpathStart, 0.001)) {
          segments.push({ command: 'L', start: current, end: subpathStart });
          current = subpathStart;
        }
        break;
    }
  }

  return segments;
}

function mutableSegmentsToPath(segments: readonly MutablePathSegment[]): string {
  const active = segments.filter((segment) => !segment.suppress);
  if (active.length === 0) {
    return '';
  }

  const parsed: ParsedSegment[] = [
    { command: 'M', values: [active[0]!.start.x, active[0]!.start.y] },
  ];
  for (const segment of active) {
    switch (segment.command) {
      case 'L':
        parsed.push({ command: 'L', values: [segment.end.x, segment.end.y] });
        break;
      case 'Q':
        parsed.push({
          command: 'Q',
          values: [segment.control!.x, segment.control!.y, segment.end.x, segment.end.y],
        });
        break;
      case 'A':
        parsed.push({
          command: 'A',
          values: [
            segment.rx!,
            segment.ry!,
            segment.angle!,
            segment.largeArc!,
            segment.sweep!,
            segment.end.x,
            segment.end.y,
          ],
        });
        break;
    }
  }
  parsed.push({ command: 'Z', values: [] });
  return serializePath(parsed);
}

function collectTemplateBleedReferenceSmallRadii(template: MailerTemplate): readonly number[] {
  const radii = new Set<number>();

  for (const bleed of template.bleeds) {
    for (const segment of parsePath(bleed.path)) {
      if (segment.command !== 'A') {
        continue;
      }
      const radius = round(Math.min(Math.abs(segment.values[0]), Math.abs(segment.values[1])));
      if (radius <= MAILER_TOOL_EXPORT_BLEED_MM + 0.01) {
        radii.add(radius);
      }
    }
  }

  return [...radii].sort((left, right) => left - right);
}

const MAILER_BLEED_REFERENCE_SMALL_RADII = collectTemplateBleedReferenceSmallRadii(MAILER_TEMPLATE);

const PATH_HIT_EPSILON = 0.75;

const QUADRATIC_SUBDIVISIONS = 12;

function quadraticPoint(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function vectorAngle(ux: number, uy: number, vx: number, vy: number) {
  const dot = ux * vx + uy * vy;
  const det = ux * vy - uy * vx;
  return Math.atan2(det, dot);
}

function arcToPolyline(start: Point, segment: Extract<ParsedSegment, { command: 'A' }>): Point[] {
  const geometry = resolveArcGeometry(start, segment);
  if (!geometry) {
    return [{ x: segment.values[5], y: segment.values[6] }];
  }

  const subdivisions = Math.max(
    8,
    Math.ceil(
      ((Math.abs(geometry.deltaAngle) / (Math.PI / 8)) * Math.max(geometry.rx, geometry.ry)) / 12,
    ),
  );
  const points: Point[] = [];
  const angle = (geometry.angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);

  for (let step = 1; step <= subdivisions; step += 1) {
    const theta = geometry.startAngle + (geometry.deltaAngle * step) / subdivisions;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    points.push({
      x: geometry.center.x + geometry.rx * cosPhi * cosTheta - geometry.ry * sinPhi * sinTheta,
      y: geometry.center.y + geometry.rx * sinPhi * cosTheta + geometry.ry * cosPhi * sinTheta,
    });
  }

  points[points.length - 1] = geometry.end;
  return points;
}

function pointsAlmostEqual(a: Point, b: Point, epsilon = PATH_HIT_EPSILON / 2) {
  return Math.abs(a.x - b.x) <= epsilon && Math.abs(a.y - b.y) <= epsilon;
}

function pathToOutline(path: string): Point[] {
  const segments = parsePath(path);
  const outline: Point[] = [];
  let current: Point | null = null;
  let subpathStart: Point | null = null;

  for (const segment of segments) {
    switch (segment.command) {
      case 'M': {
        current = { x: segment.values[0], y: segment.values[1] };
        subpathStart = current;
        if (outline.length === 0 || !pointsAlmostEqual(outline[outline.length - 1]!, current)) {
          outline.push(current);
        }
        break;
      }
      case 'L': {
        current = { x: segment.values[0], y: segment.values[1] };
        outline.push(current);
        break;
      }
      case 'Q': {
        if (!current) {
          break;
        }
        const control = { x: segment.values[0], y: segment.values[1] };
        const end = { x: segment.values[2], y: segment.values[3] };
        for (let step = 1; step <= QUADRATIC_SUBDIVISIONS; step += 1) {
          outline.push(quadraticPoint(current, control, end, step / QUADRATIC_SUBDIVISIONS));
        }
        current = end;
        break;
      }
      case 'A': {
        if (!current) {
          break;
        }
        const points = arcToPolyline(current, segment);
        outline.push(...points);
        current = points[points.length - 1] ?? current;
        break;
      }
      case 'Z': {
        if (
          subpathStart &&
          outline.length > 0 &&
          !pointsAlmostEqual(outline[outline.length - 1]!, subpathStart)
        ) {
          outline.push(subpathStart);
        }
        current = subpathStart;
        break;
      }
    }
  }

  return outline;
}

function signedPolygonArea(points: readonly Point[]): number {
  if (points.length < 3) {
    return 0;
  }
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const next = points[(index + 1) % points.length]!;
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}

function normalizeVector(x: number, y: number): Point {
  const length = Math.hypot(x, y);
  if (length <= Number.EPSILON) {
    return { x: 0, y: 0 };
  }
  return { x: x / length, y: y / length };
}

function lineIntersection(
  pointA: Point,
  directionA: Point,
  pointB: Point,
  directionB: Point,
): Point | null {
  const denominator = directionA.x * directionB.y - directionA.y * directionB.x;
  if (Math.abs(denominator) <= 1e-6) {
    return null;
  }

  const delta = { x: pointB.x - pointA.x, y: pointB.y - pointA.y };
  const t = (delta.x * directionB.y - delta.y * directionB.x) / denominator;

  return {
    x: pointA.x + directionA.x * t,
    y: pointA.y + directionA.y * t,
  };
}

function pointDistance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

type ResolvedArcGeometry = {
  rx: number;
  ry: number;
  center: Point;
  startAngle: number;
  deltaAngle: number;
  angleDeg: number;
  largeArcFlag: number;
  sweepFlag: number;
  end: Point;
};

function resolveArcGeometry(
  start: Point,
  segment: Extract<ParsedSegment, { command: 'A' }>,
): ResolvedArcGeometry | null {
  // eslint-disable-next-line prefer-const -- Keep one tuple destructuring pass while updating its radii.
  let [rx, ry, angleDeg, largeArcFlag, sweepFlag, x, y] = segment.values;
  const end = { x, y };

  if (
    (Math.abs(start.x - end.x) <= Number.EPSILON && Math.abs(start.y - end.y) <= Number.EPSILON) ||
    rx === 0 ||
    ry === 0
  ) {
    return null;
  }

  rx = Math.abs(rx);
  ry = Math.abs(ry);

  const angle = (angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);

  const dx = (start.x - end.x) / 2;
  const dy = (start.y - end.y) / 2;
  const x1Prime = cosPhi * dx + sinPhi * dy;
  const y1Prime = -sinPhi * dx + cosPhi * dy;

  const radiiCheck = (x1Prime * x1Prime) / (rx * rx) + (y1Prime * y1Prime) / (ry * ry);
  if (radiiCheck > 1) {
    const scale = Math.sqrt(radiiCheck);
    rx *= scale;
    ry *= scale;
  }

  const sign = largeArcFlag === sweepFlag ? -1 : 1;
  const numerator = rx * rx * ry * ry - rx * rx * y1Prime * y1Prime - ry * ry * x1Prime * x1Prime;
  const denominator = rx * rx * y1Prime * y1Prime + ry * ry * x1Prime * x1Prime;
  const factor = denominator === 0 ? 0 : sign * Math.sqrt(Math.max(0, numerator / denominator));

  const cxPrime = (factor * rx * y1Prime) / ry;
  const cyPrime = (-factor * ry * x1Prime) / rx;

  const center = {
    x: cosPhi * cxPrime - sinPhi * cyPrime + (start.x + end.x) / 2,
    y: sinPhi * cxPrime + cosPhi * cyPrime + (start.y + end.y) / 2,
  };

  const startVector = {
    x: (x1Prime - cxPrime) / rx,
    y: (y1Prime - cyPrime) / ry,
  };
  const endVector = {
    x: (-x1Prime - cxPrime) / rx,
    y: (-y1Prime - cyPrime) / ry,
  };

  const startAngle = vectorAngle(1, 0, startVector.x, startVector.y);
  let deltaAngle = vectorAngle(startVector.x, startVector.y, endVector.x, endVector.y);

  if (!sweepFlag && deltaAngle > 0) {
    deltaAngle -= Math.PI * 2;
  }
  if (sweepFlag && deltaAngle < 0) {
    deltaAngle += Math.PI * 2;
  }

  return {
    rx,
    ry,
    center,
    startAngle,
    deltaAngle,
    angleDeg,
    largeArcFlag,
    sweepFlag,
    end,
  };
}

type OffsetPathSegment =
  | {
      command: 'L';
      start: Point;
      end: Point;
      sourceStart: Point;
      sourceEnd: Point;
      tangentStart: Point;
      tangentEnd: Point;
    }
  | {
      command: 'Q';
      start: Point;
      control: Point;
      end: Point;
      sourceStart: Point;
      sourceEnd: Point;
      tangentStart: Point;
      tangentEnd: Point;
    }
  | {
      command: 'A';
      start: Point;
      end: Point;
      sourceStart: Point;
      sourceEnd: Point;
      rx: number;
      ry: number;
      angle: number;
      largeArc: number;
      sweep: number;
      tangentStart: Point;
      tangentEnd: Point;
    };

type JoinKind =
  | 'continuous-envelope'
  | 'trimmed-intersection'
  | 'round-corner'
  | 'bridge-gap'
  | 'micro-feature-suppression';

type JoinResolution = {
  kind: JoinKind;
  currentExit: Point;
  nextEntry: Point;
  joinSegments: ParsedSegment[];
};

type BleedRuleAnchor = {
  kind: 'A' | 'B';
  side: 'left' | 'right';
  level: 'top' | 'bottom';
  point: Point;
  windowRadius: number;
};

function segmentVisualLength(segment: OffsetPathSegment): number {
  switch (segment.command) {
    case 'L':
      return pointDistance(segment.start, segment.end);
    case 'Q': {
      const midpoint = quadraticPoint(segment.start, segment.control, segment.end, 0.5);
      return (
        pointDistance(segment.start, segment.control) +
        pointDistance(segment.control, segment.end) +
        pointDistance(segment.start, midpoint) * 0.1
      );
    }
    case 'A': {
      const geometry = resolveArcGeometry(segment.start, {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      });
      if (!geometry) {
        return pointDistance(segment.start, segment.end);
      }
      return Math.max(geometry.rx, geometry.ry) * Math.abs(geometry.deltaAngle);
    }
  }
}

function segmentPrimaryTangent(segment: OffsetPathSegment): Point {
  return normalizeVector(
    segment.tangentStart.x + segment.tangentEnd.x,
    segment.tangentStart.y + segment.tangentEnd.y,
  );
}

function segmentHorizontalness(segment: OffsetPathSegment) {
  return Math.abs(segmentPrimaryTangent(segment).x);
}

function segmentVerticalness(segment: OffsetPathSegment) {
  return Math.abs(segmentPrimaryTangent(segment).y);
}

function isHorizontalShelfSegment(segment: OffsetPathSegment, distance: number) {
  return (
    segment.command === 'L' &&
    segmentVisualLength(segment) >= distance * 4 &&
    segmentHorizontalness(segment) >= 0.94
  );
}

function isDiagonalSegment(segment: OffsetPathSegment, distance: number) {
  const tangent = segmentPrimaryTangent(segment);
  return (
    segmentVisualLength(segment) >= distance * 1.2 &&
    Math.abs(tangent.x) > 0.2 &&
    Math.abs(tangent.y) > 0.2 &&
    Math.abs(tangent.x) < 0.95 &&
    Math.abs(tangent.y) < 0.95
  );
}

function pointOnOffsetSegment(segment: OffsetPathSegment, t: number): Point {
  const clampedT = Math.max(0, Math.min(1, t));
  switch (segment.command) {
    case 'L':
      return lerpPoint(segment.start, segment.end, clampedT);
    case 'Q':
      return quadraticPoint(segment.start, segment.control, segment.end, clampedT);
    case 'A': {
      const geometry = resolveArcGeometry(segment.start, {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      });
      if (!geometry) {
        return lerpPoint(segment.start, segment.end, clampedT);
      }
      return ellipsePointAtAngle(geometry, geometry.startAngle + geometry.deltaAngle * clampedT);
    }
  }
}

function tangentOnOffsetSegment(segment: OffsetPathSegment, t: number): Point {
  const clampedT = Math.max(0, Math.min(1, t));
  switch (segment.command) {
    case 'L':
      return normalizeVector(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
    case 'Q': {
      const derivative = quadraticDerivative(segment.start, segment.control, segment.end, clampedT);
      return normalizeVector(derivative.x, derivative.y);
    }
    case 'A': {
      const geometry = resolveArcGeometry(segment.start, {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      });
      if (!geometry) {
        return normalizeVector(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
      }
      return ellipseTangentAtAngle(geometry, geometry.startAngle + geometry.deltaAngle * clampedT);
    }
  }
}

function closestParameterOnOffsetSegment(segment: OffsetPathSegment, point: Point): number {
  if (segment.command === 'L') {
    const dx = segment.end.x - segment.start.x;
    const dy = segment.end.y - segment.start.y;
    const denominator = dx * dx + dy * dy;
    if (denominator <= Number.EPSILON) {
      return 0;
    }
    return Math.max(
      0,
      Math.min(
        1,
        ((point.x - segment.start.x) * dx + (point.y - segment.start.y) * dy) / denominator,
      ),
    );
  }

  let bestT = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  const subdivisions = 32;
  for (let step = 0; step <= subdivisions; step += 1) {
    const t = step / subdivisions;
    const candidate = pointOnOffsetSegment(segment, t);
    const distance = pointDistance(candidate, point);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestT = t;
    }
  }
  return bestT;
}

function trimOffsetSegmentEnd(segment: OffsetPathSegment, end: Point): OffsetPathSegment {
  if (pointsAlmostEqual(segment.end, end, 0.01)) {
    return segment;
  }
  const t = closestParameterOnOffsetSegment(segment, end);
  const tangentEnd = tangentOnOffsetSegment(segment, t);
  return {
    ...segment,
    end,
    tangentEnd:
      Math.abs(tangentEnd.x) <= Number.EPSILON && Math.abs(tangentEnd.y) <= Number.EPSILON
        ? normalizeVector(end.x - segment.start.x, end.y - segment.start.y)
        : tangentEnd,
  };
}

function trimOffsetSegmentStart(segment: OffsetPathSegment, start: Point): OffsetPathSegment {
  if (pointsAlmostEqual(segment.start, start, 0.01)) {
    return segment;
  }
  const t = closestParameterOnOffsetSegment(segment, start);
  const tangentStart = tangentOnOffsetSegment(segment, t);
  return {
    ...segment,
    start,
    tangentStart:
      Math.abs(tangentStart.x) <= Number.EPSILON && Math.abs(tangentStart.y) <= Number.EPSILON
        ? normalizeVector(segment.end.x - start.x, segment.end.y - start.y)
        : tangentStart,
  };
}

function trimOffsetSegmentNearAnchor(
  segment: OffsetPathSegment,
  point: Point,
  anchor: Point,
): OffsetPathSegment {
  return pointDistance(segment.start, anchor) <= pointDistance(segment.end, anchor)
    ? trimOffsetSegmentStart(segment, point)
    : trimOffsetSegmentEnd(segment, point);
}

function retreatTrimPointFromAnchor(
  segment: OffsetPathSegment,
  pivot: Point,
  anchor: Point,
  retreatDistance: number,
): Point {
  const segmentLength = Math.max(segmentVisualLength(segment), 0.001);
  const pivotT = closestParameterOnOffsetSegment(segment, pivot);
  const trimStart = pointDistance(segment.start, anchor) <= pointDistance(segment.end, anchor);
  const deltaT = Math.min(0.35, retreatDistance / segmentLength);
  const targetT = trimStart ? Math.min(1, pivotT + deltaT) : Math.max(0, pivotT - deltaT);
  return pointOnOffsetSegment(segment, targetT);
}

function matchesAnchorSide(segment: OffsetPathSegment, anchor: BleedRuleAnchor) {
  const midpoint = sourceSegmentMidpoint(segment);
  return anchor.side === 'left'
    ? midpoint.x <= anchor.point.x + 6
    : midpoint.x >= anchor.point.x - 6;
}

function matchesAnchorLevel(segment: OffsetPathSegment, anchor: BleedRuleAnchor) {
  const midpoint = sourceSegmentMidpoint(segment);
  return anchor.level === 'top'
    ? midpoint.y <= anchor.point.y + 12
    : midpoint.y >= anchor.point.y - 12;
}

function segmentHasReferenceSmallRadius(segment: OffsetPathSegment): boolean {
  if (segment.command !== 'A') {
    return false;
  }
  const minRadius = round(Math.min(Math.abs(segment.rx), Math.abs(segment.ry)));
  return MAILER_BLEED_REFERENCE_SMALL_RADII.some((radius) => Math.abs(radius - minRadius) <= 0.35);
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function buildJoinControlPoint(
  start: Point,
  end: Point,
  sharedPoint: Point,
  currentTangent: Point,
  nextTangent: Point,
  distance: number,
  pullTowardShared: boolean,
): Point {
  const midpoint = lerpPoint(start, end, 0.5);
  const fromSharedStart = normalizeVector(start.x - sharedPoint.x, start.y - sharedPoint.y);
  const fromSharedEnd = normalizeVector(end.x - sharedPoint.x, end.y - sharedPoint.y);
  const outwardBisector = normalizeVector(
    fromSharedStart.x + fromSharedEnd.x,
    fromSharedStart.y + fromSharedEnd.y,
  );
  const tangentBlend = normalizeVector(
    currentTangent.x + nextTangent.x,
    currentTangent.y + nextTangent.y,
  );
  const fallback = normalizeVector(midpoint.x - sharedPoint.x, midpoint.y - sharedPoint.y);
  const blend =
    Math.abs(outwardBisector.x) > Number.EPSILON || Math.abs(outwardBisector.y) > Number.EPSILON
      ? outwardBisector
      : Math.abs(tangentBlend.x) > Number.EPSILON || Math.abs(tangentBlend.y) > Number.EPSILON
        ? tangentBlend
        : fallback;
  const span = pointDistance(start, end);
  const lift = Math.min(distance * 1.5, Math.max(distance * 0.45, span * 0.35));
  const pushedMidpoint = {
    x: midpoint.x + blend.x * lift,
    y: midpoint.y + blend.y * lift,
  };

  if (!pullTowardShared) {
    return pushedMidpoint;
  }

  const softenTarget = lerpPoint(sharedPoint, midpoint, 0.35);
  return lerpPoint(pushedMidpoint, softenTarget, 0.6);
}

function lineParameterForPoint(origin: Point, direction: Point, point: Point): number {
  return (point.x - origin.x) * direction.x + (point.y - origin.y) * direction.y;
}

function isUsableJoinIntersection(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  intersection: Point | null,
  distance: number,
): intersection is Point {
  if (!intersection) {
    return false;
  }

  const currentAdvance = lineParameterForPoint(current.end, current.tangentEnd, intersection);
  const nextAdvance = lineParameterForPoint(next.start, next.tangentStart, intersection);
  const trimLimit = distance * 4.2;

  return (
    currentAdvance >= -distance * 0.4 &&
    nextAdvance <= distance * 0.4 &&
    pointDistance(intersection, current.end) <= trimLimit &&
    pointDistance(intersection, next.start) <= trimLimit
  );
}

function isRecoverableJoinIntersection(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  intersection: Point | null,
  distance: number,
): intersection is Point {
  if (!intersection) {
    return false;
  }

  const currentAdvance = lineParameterForPoint(current.end, current.tangentEnd, intersection);
  const nextAdvance = lineParameterForPoint(next.start, next.tangentStart, intersection);
  const trimLimit = distance * 8.5;

  return (
    currentAdvance >= -distance * 1.4 &&
    nextAdvance <= distance * 1.4 &&
    pointDistance(intersection, current.end) <= trimLimit &&
    pointDistance(intersection, next.start) <= trimLimit
  );
}

function outwardNormal(direction: Point, isClockwise: boolean): Point {
  return isClockwise ? { x: -direction.y, y: direction.x } : { x: direction.y, y: -direction.x };
}

function translatePoint(point: Point, vector: Point, distance: number): Point {
  return {
    x: point.x + vector.x * distance,
    y: point.y + vector.y * distance,
  };
}

function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y;
}

function quadraticDerivative(p0: Point, p1: Point, p2: Point, t: number): Point {
  return {
    x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
  };
}

function ellipsePointAtAngle(geometry: ResolvedArcGeometry, theta: number): Point {
  const angle = (geometry.angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);
  return {
    x: geometry.center.x + geometry.rx * cosPhi * cosTheta - geometry.ry * sinPhi * sinTheta,
    y: geometry.center.y + geometry.rx * sinPhi * cosTheta + geometry.ry * cosPhi * sinTheta,
  };
}

function ellipseTangentAtAngle(geometry: ResolvedArcGeometry, theta: number): Point {
  const angle = (geometry.angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);
  return normalizeVector(
    -geometry.rx * cosPhi * sinTheta - geometry.ry * sinPhi * cosTheta,
    -geometry.rx * sinPhi * sinTheta + geometry.ry * cosPhi * cosTheta,
  );
}

function orientation(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function mergeShortResolvedLineSegments(
  segments: OffsetPathSegment[],
  distance: number,
): OffsetPathSegment[] {
  if (segments.length < 3) {
    return segments;
  }
  const minLength = Math.max(0.9, distance * 0.45);
  const merged: OffsetPathSegment[] = [];

  for (let index = 0; index < segments.length; index += 1) {
    const current = segments[index]!;
    const previous = merged[merged.length - 1];
    const next = segments[(index + 1) % segments.length];
    const isTinyLine =
      current.command === 'L' && pointDistance(current.start, current.end) < minLength;

    if (
      isTinyLine &&
      previous &&
      next &&
      previous.command === 'L' &&
      next.command === 'L' &&
      Math.abs(orientation(previous.start, previous.end, next.end)) < 0.2
    ) {
      merged[merged.length - 1] = {
        ...previous,
        end: next.end,
        sourceEnd: next.sourceEnd,
        tangentEnd: next.tangentEnd,
      };
      index += 1;
      continue;
    }

    merged.push(current);
  }

  return merged;
}

function mergeCollinearResolvedLineSegments(
  segments: OffsetPathSegment[],
  distance: number,
): OffsetPathSegment[] {
  if (segments.length < 2) {
    return segments;
  }

  const merged: OffsetPathSegment[] = [];
  const minMergeLength = Math.max(distance * 0.35, 1.2);

  for (const current of segments) {
    const previous = merged[merged.length - 1];
    if (
      previous &&
      previous.command === 'L' &&
      current.command === 'L' &&
      pointDistance(previous.end, current.start) <= 0.2 &&
      dot(previous.tangentEnd, current.tangentStart) >= 0.997 &&
      (segmentVisualLength(previous) <= minMergeLength ||
        segmentVisualLength(current) <= minMergeLength)
    ) {
      merged[merged.length - 1] = {
        ...previous,
        end: current.end,
        sourceEnd: current.sourceEnd,
        tangentEnd: current.tangentEnd,
      };
      continue;
    }

    merged.push(current);
  }

  return merged;
}

function softenMicroStepSegments(
  segments: OffsetPathSegment[],
  distance: number,
): OffsetPathSegment[] {
  if (segments.length < 3) {
    return segments;
  }

  const softened = [...segments];
  const maxMicroStep = Math.max(distance * 0.95, 4.75);

  for (let index = 0; index < softened.length; index += 1) {
    const previous = softened[(index - 1 + softened.length) % softened.length]!;
    const current = softened[index]!;
    const next = softened[(index + 1) % softened.length]!;

    if (
      current.command !== 'L' ||
      segmentVisualLength(current) > maxMicroStep ||
      dot(previous.tangentEnd, next.tangentStart) < 0.9
    ) {
      continue;
    }

    const bridged = normalizeVector(next.end.x - previous.start.x, next.end.y - previous.start.y);
    softened[index] = {
      ...current,
      start: current.start,
      end: current.end,
      tangentStart: bridged,
      tangentEnd: bridged,
    };
  }

  return softened;
}

function preprocessBleedSourceSegments(path: string, distance: number): OffsetPathSegment[] {
  return softenMicroStepSegments(
    mergeCollinearResolvedLineSegments(
      mergeShortResolvedLineSegments(buildResolvedPathSegments(path), distance),
      distance,
    ),
    distance,
  );
}

function buildResolvedPathSegments(path: string): OffsetPathSegment[] {
  const segments = parsePath(path);
  const resolved: OffsetPathSegment[] = [];
  let current: Point | null = null;
  let subpathStart: Point | null = null;

  for (const segment of segments) {
    switch (segment.command) {
      case 'M':
        current = { x: segment.values[0], y: segment.values[1] };
        subpathStart = current;
        break;
      case 'L': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[0], y: segment.values[1] };
        const tangent = normalizeVector(end.x - current.x, end.y - current.y);
        resolved.push({
          command: 'L',
          start: current,
          end,
          sourceStart: current,
          sourceEnd: end,
          tangentStart: tangent,
          tangentEnd: tangent,
        });
        current = end;
        break;
      }
      case 'Q': {
        if (!current) {
          break;
        }
        const control = { x: segment.values[0], y: segment.values[1] };
        const end = { x: segment.values[2], y: segment.values[3] };
        const tangentStart = normalizeVector(control.x - current.x, control.y - current.y);
        const tangentEnd = normalizeVector(end.x - control.x, end.y - control.y);
        const fallbackTangent = normalizeVector(end.x - current.x, end.y - current.y);
        resolved.push({
          command: 'Q',
          start: current,
          control,
          end,
          sourceStart: current,
          sourceEnd: end,
          tangentStart:
            Math.abs(tangentStart.x) <= Number.EPSILON && Math.abs(tangentStart.y) <= Number.EPSILON
              ? fallbackTangent
              : tangentStart,
          tangentEnd:
            Math.abs(tangentEnd.x) <= Number.EPSILON && Math.abs(tangentEnd.y) <= Number.EPSILON
              ? fallbackTangent
              : tangentEnd,
        });
        current = end;
        break;
      }
      case 'A': {
        if (!current) {
          break;
        }
        const geometry = resolveArcGeometry(current, segment);
        const resolvedEnd = geometry?.end ?? { x: segment.values[5], y: segment.values[6] };
        const tangentStart = geometry
          ? ellipseTangentAtAngle(geometry, geometry.startAngle)
          : normalizeVector(resolvedEnd.x - current.x, resolvedEnd.y - current.y);
        const tangentEnd = geometry
          ? ellipseTangentAtAngle(geometry, geometry.startAngle + geometry.deltaAngle)
          : normalizeVector(resolvedEnd.x - current.x, resolvedEnd.y - current.y);
        resolved.push({
          command: 'A',
          start: current,
          end: resolvedEnd,
          sourceStart: current,
          sourceEnd: resolvedEnd,
          rx: geometry?.rx ?? Math.abs(segment.values[0]),
          ry: geometry?.ry ?? Math.abs(segment.values[1]),
          angle: geometry?.angleDeg ?? segment.values[2],
          largeArc: geometry?.largeArcFlag ?? segment.values[3],
          sweep: geometry?.sweepFlag ?? segment.values[4],
          tangentStart,
          tangentEnd,
        });
        current = resolvedEnd;
        break;
      }
      case 'Z':
        current = subpathStart;
        break;
    }
  }

  return resolved;
}

function offsetQuadraticControlPoint(
  start: Point,
  control: Point,
  end: Point,
  isClockwise: boolean,
  distance: number,
): Point {
  const tangentStart = normalizeVector(control.x - start.x, control.y - start.y);
  const tangentMid = normalizeVector(
    quadraticDerivative(start, control, end, 0.5).x,
    quadraticDerivative(start, control, end, 0.5).y,
  );
  const tangentEnd = normalizeVector(end.x - control.x, end.y - control.y);
  const midpoint = quadraticPoint(start, control, end, 0.5);
  const offsetStart = translatePoint(start, outwardNormal(tangentStart, isClockwise), distance);
  const offsetEnd = translatePoint(end, outwardNormal(tangentEnd, isClockwise), distance);
  const offsetMid = translatePoint(midpoint, outwardNormal(tangentMid, isClockwise), distance);
  const mirroredMid = {
    x: 2 * offsetMid.x - (offsetStart.x + offsetEnd.x) / 2,
    y: 2 * offsetMid.y - (offsetStart.y + offsetEnd.y) / 2,
  };
  return {
    x: mirroredMid.x,
    y: mirroredMid.y,
  };
}

function buildOffsetPathSegments(path: string, distance: number): OffsetPathSegment[] {
  const resolvedSegments = preprocessBleedSourceSegments(path, distance);
  const outline = dedupeSequentialPoints(pathToOutline(path));
  const isClockwise = signedPolygonArea(outline) < 0;

  return resolvedSegments.map<OffsetPathSegment>((segment) => {
    const startNormal = outwardNormal(segment.tangentStart, isClockwise);
    const endNormal = outwardNormal(segment.tangentEnd, isClockwise);
    const offsetStart = translatePoint(segment.start, startNormal, distance);
    const offsetEnd = translatePoint(segment.end, endNormal, distance);

    switch (segment.command) {
      case 'L':
        return {
          command: 'L',
          start: offsetStart,
          end: offsetEnd,
          sourceStart: segment.sourceStart,
          sourceEnd: segment.sourceEnd,
          tangentStart: segment.tangentStart,
          tangentEnd: segment.tangentEnd,
        };
      case 'Q':
        return {
          command: 'Q',
          start: offsetStart,
          control: offsetQuadraticControlPoint(
            segment.sourceStart,
            segment.control,
            segment.sourceEnd,
            isClockwise,
            distance,
          ),
          end: offsetEnd,
          sourceStart: segment.sourceStart,
          sourceEnd: segment.sourceEnd,
          tangentStart: segment.tangentStart,
          tangentEnd: segment.tangentEnd,
        };
      case 'A': {
        const sourceSegment: Extract<ParsedSegment, { command: 'A' }> = {
          command: 'A',
          values: [
            segment.rx,
            segment.ry,
            segment.angle,
            segment.largeArc,
            segment.sweep,
            segment.end.x,
            segment.end.y,
          ],
        };
        const geometry = resolveArcGeometry(segment.start, sourceSegment);
        const midTheta = geometry ? geometry.startAngle + geometry.deltaAngle / 2 : 0;
        const midpoint = geometry ? ellipsePointAtAngle(geometry, midTheta) : segment.start;
        const midpointTangent = geometry
          ? ellipseTangentAtAngle(geometry, midTheta)
          : segment.tangentStart;
        const midpointNormal = outwardNormal(midpointTangent, isClockwise);
        const radialSign =
          geometry &&
          (midpoint.x - geometry.center.x) * midpointNormal.x +
            (midpoint.y - geometry.center.y) * midpointNormal.y >=
            0
            ? 1
            : -1;

        return {
          command: 'A',
          start: offsetStart,
          end: offsetEnd,
          sourceStart: segment.sourceStart,
          sourceEnd: segment.sourceEnd,
          rx: Math.max(0.01, segment.rx + radialSign * distance),
          ry: Math.max(0.01, segment.ry + radialSign * distance),
          angle: segment.angle,
          largeArc: segment.largeArc,
          sweep: segment.sweep,
          tangentStart: segment.tangentStart,
          tangentEnd: segment.tangentEnd,
        };
      }
    }
  });
}

function offsetPathSegmentToParsedSegment(segment: OffsetPathSegment): ParsedSegment {
  switch (segment.command) {
    case 'L':
      return { command: 'L', values: [segment.end.x, segment.end.y] };
    case 'Q':
      return {
        command: 'Q',
        values: [segment.control.x, segment.control.y, segment.end.x, segment.end.y],
      };
    case 'A':
      return {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      };
  }
}

function isVerticalStructuralSegment(segment: OffsetPathSegment, distance: number) {
  return (
    segment.command === 'L' &&
    segmentVisualLength(segment) >= distance * 4 &&
    segmentVerticalness(segment) >= 0.94
  );
}

function isABMicroSegment(segment: OffsetPathSegment, distance: number) {
  if (segment.command === 'A') {
    return (
      segmentHasReferenceSmallRadius(segment) && segmentVisualLength(segment) <= distance * 4.8
    );
  }
  if (segment.command !== 'L') {
    return false;
  }
  return segmentVisualLength(segment) <= distance * 3.6;
}

function buildATypeIntersection(
  leading: OffsetPathSegment,
  trailing: OffsetPathSegment,
  distance: number,
): Point | null {
  const intersection = lineIntersection(
    leading.end,
    leading.tangentEnd,
    trailing.start,
    trailing.tangentStart,
  );
  if (!intersection) {
    return null;
  }

  if (
    pointDistance(intersection, leading.start) > segmentVisualLength(leading) + distance * 6 ||
    pointDistance(intersection, leading.end) > segmentVisualLength(leading) + distance * 6 ||
    pointDistance(intersection, trailing.start) > segmentVisualLength(trailing) + distance * 6 ||
    pointDistance(intersection, trailing.end) > segmentVisualLength(trailing) + distance * 6
  ) {
    return null;
  }

  return intersection;
}

function buildAShoulderCutoff(
  leading: OffsetPathSegment,
  trailing: OffsetPathSegment,
  anchor: Point,
  distance: number,
): { cutoff: Point; intersection: Point } | null {
  const intersection = buildATypeIntersection(leading, trailing, distance);
  if (!intersection) {
    return null;
  }

  const retreatDistance = distance * 1.35;
  const leadingTrimPoint = retreatTrimPointFromAnchor(
    leading,
    intersection,
    anchor,
    retreatDistance,
  );
  const trailingTrimPoint = retreatTrimPointFromAnchor(
    trailing,
    intersection,
    anchor,
    retreatDistance,
  );

  const cutoff = lerpPoint(leadingTrimPoint, trailingTrimPoint, 0.5);
  return { cutoff, intersection };
}

function buildBTypeCorner(
  leading: OffsetPathSegment,
  trailing: OffsetPathSegment,
  distance: number,
): Point | null {
  const leadingHorizontal = isHorizontalShelfSegment(leading, distance);
  const leadingVertical = isVerticalStructuralSegment(leading, distance);
  const trailingHorizontal = isHorizontalShelfSegment(trailing, distance);
  const trailingVertical = isVerticalStructuralSegment(trailing, distance);

  if (leadingHorizontal && trailingVertical) {
    return { x: trailing.start.x, y: leading.end.y };
  }

  if (leadingVertical && trailingHorizontal) {
    return { x: leading.end.x, y: trailing.start.y };
  }

  return null;
}

function sourceSegmentMidpoint(segment: OffsetPathSegment): Point {
  return {
    x: (segment.sourceStart.x + segment.sourceEnd.x) / 2,
    y: (segment.sourceStart.y + segment.sourceEnd.y) / 2,
  };
}

function distanceFromSegmentToAnchor(segment: OffsetPathSegment, anchor: Point) {
  const midpoint = sourceSegmentMidpoint(segment);
  return Math.min(
    pointDistance(segment.sourceStart, anchor),
    pointDistance(segment.sourceEnd, anchor),
    pointDistance(midpoint, anchor),
  );
}

function nearestSegmentIndex(
  segments: readonly OffsetPathSegment[],
  indices: readonly number[],
  predicate: (segment: OffsetPathSegment) => boolean,
  anchor: Point,
) {
  const matches = indices
    .filter((index) => segments[index]! && predicate(segments[index]))
    .map((index) => ({
      index,
      distance: distanceFromSegmentToAnchor(segments[index]!, anchor),
    }))
    .sort((left, right) => left.distance - right.distance);
  return matches[0]?.index ?? null;
}

function buildAnchorPairCandidates(
  segments: readonly OffsetPathSegment[],
  indices: readonly number[],
  leadingPredicate: (segment: OffsetPathSegment) => boolean,
  trailingPredicate: (segment: OffsetPathSegment) => boolean,
  anchor: BleedRuleAnchor,
) {
  const sorted = [...indices].sort((left, right) => left - right);
  const candidates: Array<{
    leadingIndex: number;
    trailingIndex: number;
    suppressedCount: number;
    distanceScore: number;
  }> = [];

  for (const leadingIndex of sorted) {
    const leading = segments[leadingIndex];
    if (!leading || !leadingPredicate(leading)) {
      continue;
    }
    if (!matchesAnchorSide(leading, anchor) || !matchesAnchorLevel(leading, anchor)) {
      continue;
    }

    for (const trailingIndex of sorted) {
      if (trailingIndex <= leadingIndex) {
        continue;
      }
      const trailing = segments[trailingIndex];
      if (!trailing || !trailingPredicate(trailing)) {
        continue;
      }
      if (!matchesAnchorSide(trailing, anchor) || !matchesAnchorLevel(trailing, anchor)) {
        continue;
      }

      const suppressedCount = trailingIndex - leadingIndex - 1;
      if (suppressedCount < 1) {
        continue;
      }

      candidates.push({
        leadingIndex,
        trailingIndex,
        suppressedCount,
        distanceScore:
          distanceFromSegmentToAnchor(leading, anchor.point) +
          distanceFromSegmentToAnchor(trailing, anchor.point),
      });
    }
  }

  return candidates.sort((left, right) => {
    if (left.suppressedCount !== right.suppressedCount) {
      return right.suppressedCount - left.suppressedCount;
    }
    return left.distanceScore - right.distanceScore;
  });
}

function pickAnchorRange(
  segments: readonly OffsetPathSegment[],
  indices: readonly number[],
  anchor: BleedRuleAnchor,
  distance: number,
): { leadingIndex: number; trailingIndex: number } | null {
  if (anchor.kind === 'A') {
    const candidates = buildAnchorPairCandidates(
      segments,
      indices,
      (segment) =>
        (isDiagonalSegment(segment, distance) || isHorizontalShelfSegment(segment, distance)) &&
        !isABMicroSegment(segment, distance),
      (segment) =>
        (isDiagonalSegment(segment, distance) || isHorizontalShelfSegment(segment, distance)) &&
        !isABMicroSegment(segment, distance),
      anchor,
    ).filter(({ leadingIndex, trailingIndex }) => {
      const leading = segments[leadingIndex];
      const trailing = segments[trailingIndex];
      return (
        !!leading &&
        !!trailing &&
        isDiagonalSegment(leading, distance) !== isDiagonalSegment(trailing, distance)
      );
    });

    return candidates[0]
      ? {
          leadingIndex: candidates[0].leadingIndex,
          trailingIndex: candidates[0].trailingIndex,
        }
      : null;
  }

  const strategies: Record<
    `${BleedRuleAnchor['side']}-${BleedRuleAnchor['level']}`,
    {
      leadingPredicate: (segment: OffsetPathSegment) => boolean;
      trailingPredicate: (segment: OffsetPathSegment) => boolean;
    }
  > = {
    'left-top': {
      leadingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
      trailingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
    },
    'right-top': {
      leadingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
      trailingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
    },
    'left-bottom': {
      leadingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
      trailingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
    },
    'right-bottom': {
      leadingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
      trailingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
    },
  };

  const strategy = strategies[`${anchor.side}-${anchor.level}`];
  if (!strategy) {
    return null;
  }

  const candidates = buildAnchorPairCandidates(
    segments,
    indices,
    strategy.leadingPredicate,
    strategy.trailingPredicate,
    anchor,
  );

  return candidates[0]
    ? {
        leadingIndex: candidates[0].leadingIndex,
        trailingIndex: candidates[0].trailingIndex,
      }
    : null;
}

function applyABLocalRules(
  offsetSegments: readonly OffsetPathSegment[],
  distance: number,
  anchors: readonly BleedRuleAnchor[],
): OffsetPathSegment[] {
  if (offsetSegments.length < 3) {
    return [...offsetSegments];
  }

  const rewritten = offsetSegments.map((segment) => ({ ...segment }));
  const suppress = new Set<number>();

  for (const anchor of anchors) {
    const nearbyIndices = rewritten
      .map((segment, index) => ({
        index,
        distance: distanceFromSegmentToAnchor(segment, anchor.point),
      }))
      .filter((entry) => entry.distance <= anchor.windowRadius)
      .map((entry) => entry.index);

    if (nearbyIndices.length < 2) {
      continue;
    }

    const selectedRange = pickAnchorRange(rewritten, nearbyIndices, anchor, distance);
    if (selectedRange) {
      const { leadingIndex, trailingIndex } = selectedRange;
      const leading = rewritten[leadingIndex];
      const trailing = rewritten[trailingIndex];

      if (leading && trailing) {
        if (anchor.kind === 'A') {
          const cutoff = buildAShoulderCutoff(leading, trailing, anchor.point, distance);
          if (cutoff) {
            rewritten[leadingIndex] = trimOffsetSegmentNearAnchor(
              leading,
              cutoff.cutoff,
              anchor.point,
            );
            rewritten[trailingIndex] = trimOffsetSegmentNearAnchor(
              trailing,
              cutoff.cutoff,
              anchor.point,
            );

            for (let index = leadingIndex + 1; index < trailingIndex; index += 1) {
              suppress.add(index);
            }
            for (const index of nearbyIndices) {
              if (index === leadingIndex || index === trailingIndex) {
                continue;
              }
              if (isABMicroSegment(rewritten[index]!, distance)) {
                suppress.add(index);
              }
            }
            continue;
          }
        } else {
          const corner = buildBTypeCorner(leading, trailing, distance);
          if (corner) {
            rewritten[leadingIndex] = trimOffsetSegmentNearAnchor(leading, corner, anchor.point);
            rewritten[trailingIndex] = trimOffsetSegmentNearAnchor(trailing, corner, anchor.point);

            for (let index = leadingIndex + 1; index < trailingIndex; index += 1) {
              suppress.add(index);
            }
            continue;
          }
        }
      }
    }

    if (anchor.kind === 'A') {
      const horizontalIndex = nearestSegmentIndex(
        rewritten,
        nearbyIndices,
        (segment) => isHorizontalShelfSegment(segment, distance),
        anchor.point,
      );
      const diagonalIndex = nearestSegmentIndex(
        rewritten,
        nearbyIndices,
        (segment) => isDiagonalSegment(segment, distance),
        anchor.point,
      );
      if (horizontalIndex == null || diagonalIndex == null) {
        continue;
      }

      const cutoff = buildAShoulderCutoff(
        rewritten[horizontalIndex]!,
        rewritten[diagonalIndex]!,
        anchor.point,
        distance,
      );
      if (!cutoff) {
        continue;
      }

      rewritten[horizontalIndex] = trimOffsetSegmentNearAnchor(
        rewritten[horizontalIndex]!,
        cutoff.cutoff,
        anchor.point,
      );
      rewritten[diagonalIndex] = trimOffsetSegmentNearAnchor(
        rewritten[diagonalIndex]!,
        cutoff.cutoff,
        anchor.point,
      );

      for (const index of nearbyIndices) {
        if (index === horizontalIndex || index === diagonalIndex) {
          continue;
        }
        if (isABMicroSegment(rewritten[index]!, distance)) {
          suppress.add(index);
        }
      }
      continue;
    }

    const horizontalIndex = nearestSegmentIndex(
      rewritten,
      nearbyIndices,
      (segment) => isHorizontalShelfSegment(segment, distance),
      anchor.point,
    );
    const verticalIndex = nearestSegmentIndex(
      rewritten,
      nearbyIndices,
      (segment) => isVerticalStructuralSegment(segment, distance),
      anchor.point,
    );
    if (horizontalIndex == null || verticalIndex == null) {
      continue;
    }

    const corner = buildBTypeCorner(
      rewritten[horizontalIndex]!,
      rewritten[verticalIndex]!,
      distance,
    );
    if (!corner) {
      continue;
    }

    rewritten[horizontalIndex] = trimOffsetSegmentNearAnchor(
      rewritten[horizontalIndex]!,
      corner,
      anchor.point,
    );
    rewritten[verticalIndex] = trimOffsetSegmentNearAnchor(
      rewritten[verticalIndex]!,
      corner,
      anchor.point,
    );
    for (const index of nearbyIndices) {
      if (index === horizontalIndex || index === verticalIndex) {
        continue;
      }
      if (isABMicroSegment(rewritten[index]!, distance)) {
        suppress.add(index);
      }
    }
  }

  return rewritten.flatMap<OffsetPathSegment>((segment, index) => {
    if (suppress.has(index)) {
      return [];
    }
    if (pointDistance(segment.start, segment.end) <= 0.05) {
      return [];
    }
    return [segment];
  });
}

function classifyJoinKind(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  distance: number,
  isClockwise: boolean,
  intersection: Point | null,
): JoinKind {
  const tangentAlignment = dot(current.tangentEnd, next.tangentStart);
  const turn =
    current.tangentEnd.x * next.tangentStart.y - current.tangentEnd.y * next.tangentStart.x;
  const isConvex = isClockwise ? turn < 0 : turn > 0;
  const currentLength = segmentVisualLength(current);
  const nextLength = segmentVisualLength(next);
  const shortFeature = currentLength < distance * 0.95 || nextLength < distance * 0.95;
  const steppedFeature = currentLength < distance * 1.6 || nextLength < distance * 1.6;
  const curvedJoin = current.command !== 'L' || next.command !== 'L';
  const referenceCorner =
    segmentHasReferenceSmallRadius(current) || segmentHasReferenceSmallRadius(next);
  const usableIntersection = isUsableJoinIntersection(current, next, intersection, distance);
  const recoverableIntersection = isRecoverableJoinIntersection(
    current,
    next,
    intersection,
    distance,
  );

  if (Math.abs(turn) <= 1e-6 || tangentAlignment > 0.995) {
    return 'continuous-envelope';
  }

  if (
    usableIntersection &&
    tangentAlignment > 0.55 &&
    (curvedJoin || currentLength < distance * 1.2 || nextLength < distance * 1.2)
  ) {
    return 'continuous-envelope';
  }

  if (
    (usableIntersection || recoverableIntersection) &&
    (!isConvex || referenceCorner || steppedFeature)
  ) {
    return 'trimmed-intersection';
  }

  if (shortFeature || steppedFeature) {
    return 'micro-feature-suppression';
  }

  if (isConvex && tangentAlignment > 0.15 && !referenceCorner) {
    return 'round-corner';
  }

  return curvedJoin || tangentAlignment < 0.4 ? 'bridge-gap' : 'micro-feature-suppression';
}

function emitJoinPath(
  resolution: JoinResolution,
  sharedPoint: Point,
  currentTangent: Point,
  nextTangent: Point,
  distance: number,
): ParsedSegment[] {
  if (pointsAlmostEqual(resolution.currentExit, resolution.nextEntry, 0.05)) {
    return [];
  }

  const joinSpan = pointDistance(resolution.currentExit, resolution.nextEntry);
  const shortPatchJoin = joinSpan <= distance * 2.2;

  switch (resolution.kind) {
    case 'continuous-envelope':
    case 'trimmed-intersection':
      return [];
    case 'round-corner': {
      const startVector = normalizeVector(
        resolution.currentExit.x - sharedPoint.x,
        resolution.currentExit.y - sharedPoint.y,
      );
      const endVector = normalizeVector(
        resolution.nextEntry.x - sharedPoint.x,
        resolution.nextEntry.y - sharedPoint.y,
      );
      const sweep = startVector.x * endVector.y - startVector.y * endVector.x > 0 ? 1 : 0;
      return [
        {
          command: 'A',
          values: [distance, distance, 0, 0, sweep, resolution.nextEntry.x, resolution.nextEntry.y],
        },
      ];
    }
    case 'bridge-gap':
    case 'micro-feature-suppression': {
      if (shortPatchJoin) {
        return [{ command: 'L', values: [resolution.nextEntry.x, resolution.nextEntry.y] }];
      }
      const control = buildJoinControlPoint(
        resolution.currentExit,
        resolution.nextEntry,
        sharedPoint,
        currentTangent,
        nextTangent,
        distance,
        resolution.kind === 'micro-feature-suppression',
      );
      return [
        {
          command: 'Q',
          values: [control.x, control.y, resolution.nextEntry.x, resolution.nextEntry.y],
        },
      ];
    }
  }
}

function collapseReferenceShoulderJoin(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  distance: number,
): Point | null {
  const currentReferenceArc = current.command === 'A' && segmentHasReferenceSmallRadius(current);
  const nextReferenceArc = next.command === 'A' && segmentHasReferenceSmallRadius(next);
  const gap = pointDistance(current.end, next.start);

  if (gap > distance * 2.8) {
    return null;
  }

  if (currentReferenceArc && next.command === 'L') {
    return next.start;
  }

  if (current.command === 'L' && nextReferenceArc) {
    return current.end;
  }

  if (currentReferenceArc && nextReferenceArc) {
    return lerpPoint(current.end, next.start, 0.5);
  }

  return null;
}

function resolveJoinGeometry(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  sharedPoint: Point,
  distance: number,
  isClockwise: boolean,
): JoinResolution {
  if (pointsAlmostEqual(current.end, next.start, 0.05)) {
    return {
      kind: 'continuous-envelope',
      currentExit: current.end,
      nextEntry: next.start,
      joinSegments: [],
    };
  }

  const intersection = lineIntersection(
    current.end,
    current.tangentEnd,
    next.start,
    next.tangentStart,
  );
  const kind = classifyJoinKind(current, next, distance, isClockwise, intersection);
  const collapsedShoulderAnchor =
    kind === 'bridge-gap' || kind === 'micro-feature-suppression'
      ? collapseReferenceShoulderJoin(current, next, distance)
      : null;
  const useIntersection =
    (kind === 'continuous-envelope' &&
      isUsableJoinIntersection(current, next, intersection, distance)) ||
    (kind === 'trimmed-intersection' &&
      isRecoverableJoinIntersection(current, next, intersection, distance));
  const currentExit = collapsedShoulderAnchor
    ? collapsedShoulderAnchor
    : useIntersection
      ? intersection
      : current.end;
  const nextEntry = collapsedShoulderAnchor
    ? collapsedShoulderAnchor
    : useIntersection
      ? intersection
      : next.start;

  const resolution: JoinResolution = {
    kind: collapsedShoulderAnchor ? 'continuous-envelope' : kind,
    currentExit,
    nextEntry,
    joinSegments: [],
  };
  resolution.joinSegments = emitJoinPath(
    resolution,
    sharedPoint,
    current.tangentEnd,
    next.tangentStart,
    distance,
  );
  return resolution;
}

function buildAdjustedBleedSegments(
  offsetSegments: readonly OffsetPathSegment[],
  distance: number,
  isClockwise: boolean,
): {
  adjustedSegments: OffsetPathSegment[];
  resolutions: JoinResolution[];
} {
  const adjustedSegments = offsetSegments.map((segment) => ({ ...segment }));
  const resolutions: JoinResolution[] = new Array<JoinResolution>(offsetSegments.length);

  for (let index = 0; index < adjustedSegments.length; index += 1) {
    const current = adjustedSegments[index]!;
    const nextIndex = (index + 1) % adjustedSegments.length;
    const next = adjustedSegments[nextIndex]!;
    const resolution = resolveJoinGeometry(current, next, current.sourceEnd, distance, isClockwise);

    adjustedSegments[index] = trimOffsetSegmentEnd(current, resolution.currentExit);
    adjustedSegments[nextIndex] = trimOffsetSegmentStart(next, resolution.nextEntry);
    resolutions[index] = {
      ...resolution,
      currentExit: adjustedSegments[index]!.end,
      nextEntry: adjustedSegments[nextIndex].start,
      joinSegments: emitJoinPath(
        {
          ...resolution,
          currentExit: adjustedSegments[index]!.end,
          nextEntry: adjustedSegments[nextIndex].start,
          joinSegments: [],
        },
        current.sourceEnd,
        adjustedSegments[index]!.tangentEnd,
        adjustedSegments[nextIndex].tangentStart,
        distance,
      ),
    };
  }

  return { adjustedSegments, resolutions };
}

function mutableSegmentLength(segment: MutablePathSegment) {
  switch (segment.command) {
    case 'L':
      return pointDistance(segment.start, segment.end);
    case 'Q': {
      const midpoint = quadraticPoint(segment.start, segment.control!, segment.end, 0.5);
      return (
        pointDistance(segment.start, segment.control!) +
        pointDistance(segment.control!, segment.end) +
        pointDistance(segment.start, midpoint) * 0.1
      );
    }
    case 'A':
      return pointDistance(segment.start, segment.end);
  }
}

function mutableSegmentDirection(segment: MutablePathSegment) {
  return normalizeVector(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
}

function mutableSegmentHorizontalness(segment: MutablePathSegment) {
  return Math.abs(mutableSegmentDirection(segment).x);
}

function mutableSegmentVerticalness(segment: MutablePathSegment) {
  return Math.abs(mutableSegmentDirection(segment).y);
}

function mutableSegmentMidpoint(segment: MutablePathSegment): Point {
  return {
    x: (segment.start.x + segment.end.x) / 2,
    y: (segment.start.y + segment.end.y) / 2,
  };
}

function mutableSegmentDistanceToPoint(segment: MutablePathSegment, point: Point) {
  const midpoint = mutableSegmentMidpoint(segment);
  return Math.min(
    pointDistance(segment.start, point),
    pointDistance(segment.end, point),
    pointDistance(midpoint, point),
  );
}

function mutableSegmentBounds(segment: MutablePathSegment) {
  return {
    minX: Math.min(segment.start.x, segment.end.x),
    maxX: Math.max(segment.start.x, segment.end.x),
    minY: Math.min(segment.start.y, segment.end.y),
    maxY: Math.max(segment.start.y, segment.end.y),
  };
}

function mutableSegmentIntersectsWindow(
  segment: MutablePathSegment,
  window: { minX: number; maxX: number; minY: number; maxY: number },
) {
  const bounds = mutableSegmentBounds(segment);
  return !(
    bounds.maxX < window.minX ||
    bounds.minX > window.maxX ||
    bounds.maxY < window.minY ||
    bounds.minY > window.maxY
  );
}

function mutableSegmentAxisDeviation(segment: MutablePathSegment, axis: 'horizontal' | 'vertical') {
  const direction = mutableSegmentDirection(segment);
  return axis === 'horizontal' ? Math.abs(direction.y) : Math.abs(direction.x);
}

function mutableSegmentDiagonalness(segment: MutablePathSegment) {
  const direction = mutableSegmentDirection(segment);
  return Math.min(Math.abs(direction.x), Math.abs(direction.y));
}

function mutableSegmentProjectionRatio(segment: MutablePathSegment, point: Point) {
  const dx = segment.end.x - segment.start.x;
  const dy = segment.end.y - segment.start.y;
  const denominator = dx * dx + dy * dy;
  if (denominator <= 1e-6) {
    return 0;
  }
  return ((point.x - segment.start.x) * dx + (point.y - segment.start.y) * dy) / denominator;
}

function trimMutableSegmentNearAnchor(segment: MutablePathSegment, point: Point, anchor: Point) {
  const trimStart = pointDistance(segment.start, anchor) <= pointDistance(segment.end, anchor);
  if (trimStart) {
    segment.start = point;
  } else {
    segment.end = point;
  }
}

function findAHotspotSeedIndex(segments: readonly MutablePathSegment[], hotspot: BleedRuleAnchor) {
  const seed = segments
    .map((segment, index) => ({ segment, index }))
    .filter(({ segment }) => !segment.suppress)
    .map(({ segment, index }) => ({
      index,
      segment,
      distance: mutableSegmentDistanceToPoint(segment, hotspot.point),
    }))
    .sort((left, right) => left.distance - right.distance)[0];

  return seed?.index ?? -1;
}

function buildAHotspotWindow(hotspot: BleedRuleAnchor) {
  const width = hotspot.windowRadius * 3.2;
  const halfHeight = hotspot.windowRadius * 1.35;
  const towardBody = hotspot.windowRadius * 1.2;

  return {
    minX: hotspot.point.x - width,
    maxX: hotspot.point.x + width,
    minY: hotspot.level === 'top' ? hotspot.point.y - halfHeight : hotspot.point.y - towardBody,
    maxY: hotspot.level === 'top' ? hotspot.point.y + towardBody : hotspot.point.y + halfHeight,
  };
}

function collectAHotspotChain(
  segments: readonly MutablePathSegment[],
  hotspot: BleedRuleAnchor,
  seedIndex: number,
) {
  const window = buildAHotspotWindow(hotspot);
  const maxStep = 8;
  let minIndex = seedIndex;
  let maxIndex = seedIndex;

  while (minIndex > 0 && seedIndex - minIndex < maxStep) {
    const nextIndex = minIndex - 1;
    if (!mutableSegmentIntersectsWindow(segments[nextIndex]!, window)) {
      break;
    }
    minIndex = nextIndex;
  }

  while (maxIndex < segments.length - 1 && maxIndex - seedIndex < maxStep) {
    const nextIndex = maxIndex + 1;
    if (!mutableSegmentIntersectsWindow(segments[nextIndex]!, window)) {
      break;
    }
    maxIndex = nextIndex;
  }

  return segments
    .map((segment, index) => ({ segment, index }))
    .filter(
      ({ segment, index }) =>
        !segment.suppress &&
        index >= minIndex &&
        index <= maxIndex &&
        mutableSegmentIntersectsWindow(segment, window),
    );
}

function resolveAHotspotPair(
  segments: readonly MutablePathSegment[],
  hotspot: BleedRuleAnchor,
): {
  horizontal: { segment: MutablePathSegment; index: number };
  diagonal: { segment: MutablePathSegment; index: number };
  intersection: Point;
} | null {
  const seedIndex = findAHotspotSeedIndex(segments, hotspot);
  if (seedIndex < 0) {
    return null;
  }

  const chain = collectAHotspotChain(segments, hotspot, seedIndex);
  if (chain.length < 4) {
    return null;
  }

  const horizontalCandidates = chain.filter(({ segment }) => {
    return (
      segment.command === 'L' &&
      mutableSegmentLength(segment) >= 20 &&
      mutableSegmentHorizontalness(segment) >= 0.9
    );
  });

  const diagonalCandidates = chain.filter(({ segment }) => {
    if (segment.command !== 'L') {
      return false;
    }
    return mutableSegmentLength(segment) >= 20 && mutableSegmentDiagonalness(segment) >= 0.2;
  });

  let best: {
    horizontal: { segment: MutablePathSegment; index: number };
    diagonal: { segment: MutablePathSegment; index: number };
    intersection: Point;
    score: number;
  } | null = null;

  for (const horizontal of horizontalCandidates) {
    for (const diagonal of diagonalCandidates) {
      if (horizontal.index === diagonal.index) {
        continue;
      }
      const minIndex = Math.min(horizontal.index, diagonal.index);
      const maxIndex = Math.max(horizontal.index, diagonal.index);
      const gap = maxIndex - minIndex - 1;
      if (gap < 1 || gap > 4) {
        continue;
      }

      const bridge = chain.filter(({ index }) => index > minIndex && index < maxIndex);
      if (bridge.length !== gap) {
        continue;
      }
      if (
        bridge.some(({ segment }) => segment.command === 'L' && mutableSegmentLength(segment) >= 20)
      ) {
        continue;
      }

      const intersection = lineIntersection(
        horizontal.segment.start,
        mutableSegmentDirection(horizontal.segment),
        diagonal.segment.start,
        mutableSegmentDirection(diagonal.segment),
      );
      if (!intersection) {
        continue;
      }

      const horizontalProjection = mutableSegmentProjectionRatio(horizontal.segment, intersection);
      const diagonalProjection = mutableSegmentProjectionRatio(diagonal.segment, intersection);
      if (
        horizontalProjection < -0.6 ||
        horizontalProjection > 1.6 ||
        diagonalProjection < -0.6 ||
        diagonalProjection > 1.6
      ) {
        continue;
      }

      const distanceScore =
        mutableSegmentDistanceToPoint(horizontal.segment, hotspot.point) +
        mutableSegmentDistanceToPoint(diagonal.segment, hotspot.point);
      const bridgeScore = bridge.reduce(
        (total, { segment }) => total + mutableSegmentLength(segment),
        0,
      );
      const directionScore =
        mutableSegmentAxisDeviation(horizontal.segment, 'horizontal') * 20 +
        Math.abs(
          mutableSegmentHorizontalness(diagonal.segment) -
            mutableSegmentVerticalness(diagonal.segment),
        ) *
          10;
      const score =
        distanceScore +
        bridgeScore * 0.8 +
        gap * 8 +
        directionScore -
        (mutableSegmentLength(horizontal.segment) + mutableSegmentLength(diagonal.segment)) * 0.02;

      if (!best || score < best.score) {
        best = { horizontal, diagonal, intersection, score };
      }
    }
  }

  if (!best) {
    return null;
  }

  return {
    horizontal: best.horizontal,
    diagonal: best.diagonal,
    intersection: best.intersection,
  };
}

function truncateBleedTailAtHotspots(path: string, hotspots: readonly BleedRuleAnchor[]) {
  const segments = pathToMutableSegments(path);

  for (const hotspot of hotspots) {
    const resolved = resolveAHotspotPair(segments, hotspot);
    if (!resolved) {
      continue;
    }

    const { horizontal, diagonal, intersection } = resolved;

    const minIndex = Math.min(horizontal.index, diagonal.index);
    const maxIndex = Math.max(horizontal.index, diagonal.index);
    if (maxIndex - minIndex < 2) {
      continue;
    }

    trimMutableSegmentNearAnchor(horizontal.segment, intersection, hotspot.point);
    trimMutableSegmentNearAnchor(diagonal.segment, intersection, hotspot.point);

    for (let index = minIndex + 1; index < maxIndex; index += 1) {
      segments[index]!.suppress = true;
    }
  }

  return mutableSegmentsToPath(segments);
}

function buildBleedPathFromCutPath(
  cutPath: string,
  distance: number,
  anchors: readonly BleedRuleAnchor[],
): string {
  const offsetSegments = applyABLocalRules(
    buildOffsetPathSegments(cutPath, distance),
    distance,
    anchors,
  );
  if (offsetSegments.length === 0) {
    return cutPath;
  }

  const outline = dedupeSequentialPoints(pathToOutline(cutPath));
  const isClockwise = signedPolygonArea(outline) < 0;
  const { adjustedSegments, resolutions } = buildAdjustedBleedSegments(
    offsetSegments,
    distance,
    isClockwise,
  );
  const pathSegments: ParsedSegment[] = [
    { command: 'M', values: [adjustedSegments[0]!.start.x, adjustedSegments[0]!.start.y] },
  ];

  for (let index = 0; index < adjustedSegments.length; index += 1) {
    const current = adjustedSegments[index]!;
    pathSegments.push(offsetPathSegmentToParsedSegment(current));
    pathSegments.push(...resolutions[index]!.joinSegments);
  }

  pathSegments.push({ command: 'Z', values: [] });
  return truncateBleedTailAtHotspots(
    serializePath(pathSegments),
    anchors.filter((anchor) => anchor.kind === 'A'),
  );
}

function buildMailerToolGeometry(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
  boxThicknessMm = MAILER_BOX_THICKNESS_MM,
): MailerToolGeometry {
  if (Math.min(lengthMm, widthMm, heightMm, boxThicknessMm) <= 0) {
    throw new Error('Mailerbox length, width, height, and board thickness must be positive.');
  }

  const l = lengthMm;
  const w = widthMm;
  const h = heightMm;
  const t = boxThicknessMm;
  const s = mailerSlotWidth(t);
  const dc = h + clampNumber(t, 1.5, 2);
  const m = h - t;
  const n = roundHalfUp(w * 0.4);
  const trh = mailerTopEarWidth(h, t);
  const trr = mailerTopEarRadius(trh);
  const topBevel = mailerTopTabBevel(t);
  const cornerR = mailerFoldCornerRadius(t);
  const bridgeOffset = mailerBridgeYOffset(t);
  const hbSlotOffset = t > 1 ? s / 2 : 1.5;

  const hx = dc + s + h;
  const hy = h + (w + t) + h;
  const totalX = l + 2 * (h + s + dc);
  const totalY = 3 * h + 2 * w;
  const slotWidth = roundHalfUp(w * 0.2);
  const slotPitch = Math.floor(w * 0.4);
  // Both rounded slots and their mating tabs must fit in the narrowest
  // supported wall. Keep the standard size when it fits; otherwise retain
  // one board thickness between the rounded ends of the two slots.
  const slotLen = Math.min(Math.max(20, slotWidth - s), slotPitch - s - t);
  const slotY1 = hy + (w - slotPitch) / 2 - slotLen / 2;
  const slotY2 = slotY1 + slotPitch;

  const boxes: MailerPanelBoxMap = {
    H: [hx, hy, l, w],
    L: [dc + s, hy, h, w],
    R: [hx + l, hy, h, w],
    LL: [dc, hy, s, w],
    RR: [hx + l + h, hy, s, w],
    HL: [0, hy + bridgeOffset, dc, w - 2 * bridgeOffset],
    HR: [hx + l + h, hy + bridgeOffset, dc, w - 2 * bridgeOffset],
    F: [hx + s, h, l - 2 * s, w + t],
    FL: [hx + s - m, h, m, w + t],
    FR: [hx + l - s, h, m, w + t],
    FT: [hx + t, 0, l - 2 * t, h],
    FTL: [hx + t - trh, topBevel, trh, h - topBevel - cornerR],
    FTR: [hx + l - t, topBevel, trh, h - topBevel - cornerR],
    FB: [hx, h + w + t, l, h],
    FBL: [hx - n + t, h + w + t, n, h],
    FBR: [hx + l - t, h + w + t, n, h],
    HB: [hx, hy + w, l, m],
    HBL: [hx - n + hbSlotOffset, hy + w, n, m],
    HBR: [hx + l - hbSlotOffset, hy + w, n, m],
  };

  const faceLabels = new Map(MAILER_TEMPLATE.faces.map((face) => [face.name, face.label]));
  const faceFillable = new Map(MAILER_TEMPLATE.faces.map((face) => [face.name, face.fillable]));
  const faceNames: readonly MailerTemplateFaceName[] = [
    'F',
    'FL',
    'FR',
    'FT',
    'FTL',
    'FTR',
    'FB',
    'FBL',
    'FBR',
    'HB',
    'HBL',
    'HBR',
    'HL',
    'HR',
    'LL',
    'RR',
    'L',
    'R',
    'H',
  ];

  const pieces: MailerToolPiece[] = faceNames.map((name) => {
    const box = boxes[name];
    const [x, y, pieceWidth, pieceHeight] = box;
    let d: string;
    switch (name) {
      case 'FL':
        d = mailerSideFlapPath(box, 'left', t);
        break;
      case 'FR':
        d = mailerSideFlapPath(box, 'right', t);
        break;
      case 'FT':
        d = mailerTopPanelPath(box, boxes.F, topBevel, cornerR);
        break;
      case 'FTL':
        d = mailerTopEarPath(box, 'left', trr);
        break;
      case 'FTR':
        d = mailerTopEarPath(box, 'right', trr);
        break;
      case 'FB':
        d = mailerFrontBottomPath(box, boxes.F, t, topBevel, cornerR);
        break;
      case 'FBL':
        d = mailerLowerSideFlapPath(box, boxes.FB[0] + t, 'left', t, cornerR);
        break;
      case 'FBR':
        d = mailerLowerSideFlapPath(box, boxes.FB[0] + boxes.FB[2] - t, 'right', t, cornerR);
        break;
      case 'HB':
        d = mailerHingedBottomPath(box, s, t);
        break;
      case 'HBL':
        d = mailerHingedBottomSidePath(box, boxes.H[0] + s / 2, 'left', s, t);
        break;
      case 'HBR':
        d = mailerHingedBottomSidePath(box, boxes.H[0] + boxes.H[2] - s / 2, 'right', s, t);
        break;
      case 'HL':
        d = mailerSideNotchedPath(box, 'left', s, t, slotY1, slotY2, slotLen, totalX);
        break;
      case 'HR':
        d = mailerSideNotchedPath(box, 'right', s, t, slotY1, slotY2, slotLen, totalX);
        break;
      case 'LL':
        d = mailerBridgePath(box, 'left', t);
        break;
      case 'RR':
        d = mailerBridgePath(box, 'right', t);
        break;
      case 'H':
        d = mailerHPanelPath(box, s, slotY1, slotY2, slotLen);
        break;
      default:
        d = mailerRectPath(x, y, pieceWidth, pieceHeight);
    }

    const outline = dedupeSequentialPoints(pathToOutline(d));
    return {
      id: MAILER_TEMPLATE_FACE_ID_MAP[name],
      label: faceLabels.get(name) ?? name,
      d,
      outline,
      bounds:
        outline.length >= 3
          ? boundsFromPoints(outline)
          : rectBounds(x, y, x + pieceWidth, y + pieceHeight),
      fillable: faceFillable.get(name) ?? true,
    };
  });

  const tabR = mailerTabCornerRadius(t);
  const hbEdge = mailerHingeBottomEdgeOffset(t);
  const hFaceTransition = mailerHFaceTransitionOffset(t);
  const creaseLines: ReadonlyArray<readonly [number, number, number, number]> = (
    [
      [boxes.F[0], boxes.F[1], boxes.F[0] + boxes.F[2], boxes.F[1]],
      [boxes.F[0] + boxes.F[2], boxes.F[1], boxes.F[0] + boxes.F[2], boxes.F[1] + boxes.F[3]],
      [boxes.F[0] + boxes.F[2], boxes.F[1] + boxes.F[3], boxes.F[0], boxes.F[1] + boxes.F[3]],
      [boxes.F[0], boxes.F[1] + boxes.F[3], boxes.F[0], boxes.F[1]],
      [
        boxes.FT[0] + boxes.FT[2],
        topBevel,
        boxes.FT[0] + boxes.FT[2],
        boxes.FT[1] + boxes.FT[3] - cornerR,
      ],
      [boxes.FT[0], boxes.FT[1] + boxes.FT[3] - cornerR, boxes.FT[0], topBevel],
      [boxes.FB[0] + t, boxes.FB[1] + boxes.FB[3] - tabR, boxes.FB[0] + t, boxes.FB[1] + cornerR],
      [
        boxes.FB[0] + boxes.FB[2] - t,
        boxes.FB[1] + cornerR,
        boxes.FB[0] + boxes.FB[2] - t,
        boxes.FB[1] + boxes.FB[3] - tabR,
      ],
      [
        boxes.H[0] + boxes.H[2] - hFaceTransition,
        boxes.H[1],
        boxes.H[0] + hFaceTransition,
        boxes.H[1],
      ],
      [
        boxes.H[0] + hbEdge,
        boxes.H[1] + boxes.H[3],
        boxes.H[0] + boxes.H[2] - hbEdge,
        boxes.H[1] + boxes.H[3],
      ],
      [
        boxes.H[0] + hbSlotOffset,
        boxes.H[1] + boxes.H[3] + tabR,
        boxes.H[0] + hbSlotOffset,
        totalY,
      ],
      [
        boxes.H[0] + boxes.H[2] - hbSlotOffset,
        totalY,
        boxes.H[0] + boxes.H[2] - hbSlotOffset,
        boxes.H[1] + boxes.H[3] + tabR,
      ],
      [
        boxes.HL[0] + boxes.HL[2],
        boxes.HL[1] + boxes.HL[3],
        boxes.HL[0] + boxes.HL[2],
        boxes.HL[1],
      ],
      [boxes.HR[0] + s, boxes.HR[1], boxes.HR[0] + s, boxes.HR[1] + boxes.HR[3]],
      [boxes.L[0], boxes.L[1] + boxes.L[3], boxes.L[0], boxes.L[1]],
      [boxes.R[0] + boxes.R[2], boxes.R[1], boxes.R[0] + boxes.R[2], boxes.R[1] + boxes.R[3]],
      [boxes.H[0] + boxes.H[2], boxes.H[1], boxes.H[0] + boxes.H[2], slotY1],
      [boxes.H[0] + boxes.H[2], slotY1 + slotLen, boxes.H[0] + boxes.H[2], slotY2],
      [boxes.H[0] + boxes.H[2], slotY2 + slotLen, boxes.H[0] + boxes.H[2], boxes.H[1] + boxes.H[3]],
      [boxes.H[0], boxes.H[1] + boxes.H[3], boxes.H[0], slotY2 + slotLen],
      [boxes.H[0], slotY2, boxes.H[0], slotY1 + slotLen],
      [boxes.H[0], slotY1, boxes.H[0], boxes.H[1]],
    ] as const
  ).map(
    ([x1, y1, x2, y2]) =>
      [cleanNumber(x1), cleanNumber(y1), cleanNumber(x2), cleanNumber(y2)] as const,
  );

  const slots = [
    mailerRoundedSlotPath(hx, slotY1, slotY1 + slotLen, s, 'left', 1),
    mailerRoundedSlotPath(hx + l, slotY1, slotY1 + slotLen, s, 'right', 0),
    mailerRoundedSlotPath(hx, slotY2, slotY2 + slotLen, s, 'left', 1),
    mailerRoundedSlotPath(hx + l, slotY2, slotY2 + slotLen, s, 'right', 0),
  ];
  const cutPaths = [
    mailerBuildCutPath(boxes, s, t, topBevel, cornerR, trr, slotY1, slotY2, slotLen, totalX),
  ];

  const overallBounds = unionBounds(pieces.map((piece) => piece.bounds));
  const cutFillPath = [...cutPaths, ...slots].join(' ');
  const outerBleedPath = buildBleedPathFromCutPath(
    cutPaths[0] ?? '',
    MAILER_TOOL_EXPORT_BLEED_MM,
    [],
  );
  return {
    pieces,
    cutPaths,
    slots,
    creaseLines,
    outerBleedPath,
    cutFillPath,
    bounds: overallBounds,
  };
}

export function getMailerToolGeometry(
  lengthMm: number,
  widthMm?: number,
  bottomGussetMm?: number,
  boardThicknessMm?: number | null,
): MailerToolGeometry {
  const width =
    Number.isFinite(widthMm) && (widthMm ?? 0) > 0 ? (widthMm as number) : MAILER_TOOL_REF_W_MM;
  const height =
    Number.isFinite(bottomGussetMm) && (bottomGussetMm ?? 0) > 0
      ? (bottomGussetMm as number)
      : MAILER_TOOL_REF_H_MM;
  const thickness =
    Number.isFinite(boardThicknessMm) && (boardThicknessMm ?? 0) > 0
      ? (boardThicknessMm as number)
      : MAILER_BOX_THICKNESS_MM;
  return buildMailerToolGeometry(lengthMm, width, height, thickness);
}
