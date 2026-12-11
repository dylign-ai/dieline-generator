import type { PouchPanelId, ShoppingBagBottomFaceKey, ShoppingBagStructureFaceKey } from '../types';

/** @deprecated 粘条已从刀网移除，保留常量供旧测试过渡。 */
export const SHOPPING_BAG_GLUE_FLAP_MM = 0;
/** @deprecated 顶翻折已从刀网移除，保留常量供旧测试过渡。 */
export const SHOPPING_BAG_TOP_FLAP_MM = 0;
export const SHOPPING_BAG_BOTTOM_FLAP_MM = 76; // F1 — bottom flap height
export const SHOPPING_BAG_WALL_THICKNESS_MM = 0.35; // D — far side panel reduction

export function resolveShoppingBagBoardThicknessMm(value?: number | null): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : SHOPPING_BAG_WALL_THICKNESS_MM;
}

export const SHOPPING_BAG_HANDLE_HOLE_SPACING_MM = 110;
export const SHOPPING_BAG_HANDLE_HOLE_RADIUS_MM = 2.5;
export const SHOPPING_BAG_HANDLE_HOLE_Y_MM = 20;

export function shoppingBagHandleHalfSpacingMm(lengthMm: number): number {
  const radius = SHOPPING_BAG_HANDLE_HOLE_RADIUS_MM;
  return Math.min(SHOPPING_BAG_HANDLE_HOLE_SPACING_MM / 2, Math.max(0, lengthMm / 2 - radius * 3));
}

type PathCommand =
  | { mtd: 'M' | 'L'; x: number; y: number }
  | {
      mtd: 'A';
      x: number;
      y: number;
      rx: number;
      ry: number;
      ang: number;
      arc: number;
      dir: number;
    }
  | { mtd: 'Z' };

function fmt(n: number): string {
  return Number(n.toFixed(4)).toString();
}

function dlistToPath(cmds: readonly PathCommand[]): string {
  return cmds
    .map((c) => {
      switch (c.mtd) {
        case 'M':
        case 'L':
          return `${c.mtd} ${fmt(c.x)} ${fmt(c.y)}`;
        case 'A':
          return `A ${fmt(c.rx)} ${fmt(c.ry)} ${fmt(c.ang)} ${fmt(c.arc)} ${fmt(c.dir)} ${fmt(c.x)} ${fmt(c.y)}`;
        case 'Z':
          return 'Z';
      }
    })
    .join(' ');
}

function isPathCommandToken(token: string): boolean {
  return /^[a-zA-Z]$/.test(token);
}

function isRelativePathCommand(command: string): boolean {
  return command !== command.toUpperCase();
}

function translatePathCoordinate(
  command: string,
  argumentIndex: number,
  value: number,
  offset: {
    x: number;
    y: number;
  },
): number {
  const normalizedCommand = command.toUpperCase();
  if (isRelativePathCommand(command)) {
    return value;
  }

  if (normalizedCommand === 'H') {
    return value + offset.x;
  }
  if (normalizedCommand === 'V') {
    return value + offset.y;
  }

  if (normalizedCommand === 'A') {
    const arcArgumentIndex = argumentIndex % 7;
    if (arcArgumentIndex === 5) {
      return value + offset.x;
    }
    if (arcArgumentIndex === 6) {
      return value + offset.y;
    }
    return value;
  }

  if ('MLTCSQ'.includes(normalizedCommand)) {
    return value + (argumentIndex % 2 === 0 ? offset.x : offset.y);
  }

  return value;
}

export function translateSvgPathData(pathData: string, offset: { x: number; y: number }): string {
  const tokens = pathData.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let currentCommand = '';
  let argumentIndex = 0;

  return tokens
    .map((token) => {
      if (isPathCommandToken(token)) {
        currentCommand = token;
        argumentIndex = 0;
        return token;
      }

      const value = Number(token);
      if (!Number.isFinite(value) || !currentCommand) {
        return token;
      }

      const translated = translatePathCoordinate(currentCommand, argumentIndex, value, offset);
      argumentIndex += 1;
      return fmt(translated);
    })
    .join(' ');
}

function rectPath(x1: number, y1: number, x2: number, y2: number): string {
  return dlistToPath([
    { mtd: 'M', x: x1, y: y1 },
    { mtd: 'L', x: x2, y: y1 },
    { mtd: 'L', x: x2, y: y2 },
    { mtd: 'L', x: x1, y: y2 },
    { mtd: 'Z' },
  ]);
}

function circlePath(cx: number, cy: number, r: number): string {
  return dlistToPath([
    { mtd: 'M', x: cx - r, y: cy },
    { mtd: 'A', x: cx + r, y: cy, rx: r, ry: r, ang: 0, arc: 0, dir: 1 },
    { mtd: 'A', x: cx - r, y: cy, rx: r, ry: r, ang: 0, arc: 0, dir: 1 },
    { mtd: 'Z' },
  ]);
}

export interface ShoppingBagToolPiece {
  id: string;
  label: string;
  d: string;
  backgroundKey: PouchPanelId | ShoppingBagBottomFaceKey | ShoppingBagStructureFaceKey;
  editable: boolean;
  highlightable: boolean;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface ShoppingBagToolGeometry {
  pieces: ShoppingBagToolPiece[];
  cutPaths: string[];
  creaseLines: Array<[number, number, number, number]>;
  holePaths: string[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function shoppingBagNetSizeMm(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
): { width: number; height: number } {
  const L = Math.max(1, lengthMm);
  const W = Math.max(1, widthMm);
  const H = Math.max(1, heightMm);
  const F1 = SHOPPING_BAG_BOTTOM_FLAP_MM;
  const D = SHOPPING_BAG_WALL_THICKNESS_MM;
  return { width: 2 * L + 2 * W - D, height: H + F1 };
}

export interface ShoppingBagNetLayoutMm {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

export function shoppingBagPrintableNetLayoutMm(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
): ShoppingBagNetLayoutMm {
  const net = shoppingBagNetSizeMm(lengthMm, widthMm, heightMm);
  return {
    width: net.width,
    height: net.height,
    offsetX: 0,
    offsetY: 0,
  };
}

export function isShoppingBagPrintablePieceBounds(bounds: { minX: number; minY: number }): boolean {
  return bounds.minX >= 0 && bounds.minY >= 0;
}

export function buildShoppingBagGeometry(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
): ShoppingBagToolGeometry {
  const L = Math.max(1, lengthMm);
  const W = Math.max(1, widthMm);
  const H = Math.max(1, heightMm);

  const F1 = SHOPPING_BAG_BOTTOM_FLAP_MM;
  const D = SHOPPING_BAG_WALL_THICKNESS_MM;

  const x0 = 0;
  const x1 = L;
  const x2 = L + W;
  const x3 = L + W + L;
  const x4 = 2 * L + 2 * W - D;

  const y0 = 0;
  const y1 = H;
  const y2 = H + F1;
  // Keep the reference 76 mm flap. On narrow faces its two corner insets
  // meet at the centre instead of crossing and inverting the printable piece.
  const bottomCornerInset = Math.min(F1, L / 2);

  const totalX = x4;
  const totalY = y2;

  const sideLCenter = x1 + W / 2;
  const sideRCenterV = x3 + W / 2;

  const poly = (pts: readonly [[number, number], ...Array<[number, number]>]): string =>
    dlistToPath([
      { mtd: 'M', x: pts[0][0], y: pts[0][1] },
      ...pts.slice(1).map((p) => ({ mtd: 'L' as const, x: p[0], y: p[1] })),
      { mtd: 'Z' },
    ]);
  const boundsOf = (pts: readonly [[number, number], ...Array<[number, number]>]) => ({
    minX: Math.min(...pts.map((p) => p[0])),
    minY: Math.min(...pts.map((p) => p[1])),
    maxX: Math.max(...pts.map((p) => p[0])),
    maxY: Math.max(...pts.map((p) => p[1])),
  });
  const rectPiece = (
    id: string,
    label: string,
    backgroundKey: ShoppingBagToolPiece['backgroundKey'],
    editable: boolean,
    highlightable: boolean,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): ShoppingBagToolPiece => ({
    id,
    label,
    d: rectPath(ax, ay, bx, by),
    backgroundKey,
    editable,
    highlightable,
    bounds: { minX: ax, minY: ay, maxX: bx, maxY: by },
  });
  const polyPiece = (
    id: string,
    label: string,
    backgroundKey: ShoppingBagToolPiece['backgroundKey'],
    editable: boolean,
    highlightable: boolean,
    pts: readonly [[number, number], ...Array<[number, number]>],
  ): ShoppingBagToolPiece => ({
    id,
    label,
    d: poly(pts),
    backgroundKey,
    editable,
    highlightable,
    bounds: boundsOf(pts),
  });

  const pieces: ShoppingBagToolPiece[] = [
    rectPiece('front', 'FRONT', 'front', true, true, x0, y0, x1, y1),
    rectPiece('sideR', 'SIDE', 'bottom', true, true, x1, y0, x2, y1),
    rectPiece('back', 'BACK', 'back', true, true, x2, y0, x3, y1),
    rectPiece('sideL', 'SIDE', 'gusset', true, true, x3, y0, x4, y1),
    // Front bottom gusset: trapezoid (outside7) + corner triangles（共用 sbFrontBottom 背景色）。
    polyPiece('frontBottom', 'BOTTOM', 'sbFrontBottom', true, true, [
      [x2, y1],
      [x3, y1],
      [x3 - bottomCornerInset, y2],
      [x2 + bottomCornerInset, y2],
    ]),
    polyPiece('frontBottomL', 'BOTTOM', 'sbFrontBottom', false, false, [
      [x2, y1],
      [x2 + bottomCornerInset, y2],
      [x2, y2],
    ]),
    polyPiece('frontBottomR', 'BOTTOM', 'sbFrontBottom', false, false, [
      [x3, y1],
      [x3, y2],
      [x3 - bottomCornerInset, y2],
    ]),
  ];

  // 外轮廓：袋身矩形 + 正面底插（含角三角外缘）。
  const cutPaths = [
    dlistToPath([
      { mtd: 'M', x: x0, y: y0 },
      { mtd: 'L', x: totalX, y: y0 },
      { mtd: 'L', x: totalX, y: y1 },
      { mtd: 'L', x: x3, y: y1 },
      { mtd: 'L', x: x3, y: y2 },
      { mtd: 'L', x: x2, y: y2 },
      { mtd: 'L', x: x2, y: y1 },
      { mtd: 'L', x: x0, y: y1 },
      { mtd: 'Z' },
    ]),
  ];

  const creaseLines: Array<[number, number, number, number]> = [
    // sideL 左侧折痕：仅袋身高度，不进入底插区域。
    [x1, y0, x1, y1],
    // 竖向折痕止于袋身底边，避免与正面底插外轮廓重叠。
    [x2, y0, x2, y1],
    [x3, y0, x3, y1],
    [sideLCenter, y0, sideLCenter, y1],
    [sideRCenterV, y0, sideRCenterV, y1],
    // 袋身底边折痕：仅正面 panel 下方一段（外轮廓上的底边不重复画虚线）。
    [x2, y1, x3, y1],
    [x2, y1, x2 + bottomCornerInset, y2],
    [x3, y1, x3 - bottomCornerInset, y2],
  ];

  const backCenter = x0 + L / 2;
  const frontCenter = x2 + L / 2;
  const bodyY = SHOPPING_BAG_HANDLE_HOLE_Y_MM;
  const rB = SHOPPING_BAG_HANDLE_HOLE_RADIUS_MM;
  // Retain one hole diameter of paper outside each hole on narrow faces.
  // The 110 mm reference spacing remains unchanged whenever it fits.
  const half = shoppingBagHandleHalfSpacingMm(L);
  const holePaths = [
    circlePath(backCenter - half, bodyY, rB),
    circlePath(backCenter + half, bodyY, rB),
    circlePath(frontCenter - half, bodyY, rB),
    circlePath(frontCenter + half, bodyY, rB),
  ];

  return {
    pieces,
    cutPaths,
    creaseLines,
    holePaths,
    bounds: { minX: 0, minY: 0, maxX: totalX, maxY: totalY },
  };
}
