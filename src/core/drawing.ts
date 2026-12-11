import type { ProductConfig, SizeUnit } from '../types';
import {
  getTemplate,
  toGeometryProduct,
  validateDielineConfig,
  type DielineConfig,
} from './config';
import {
  CUSTOMER_DIELINE_BLEED_MM,
  CUSTOMER_DIELINE_STYLE as colors,
} from '../utils/customerDielineStyle';
import { customerPanelOutlines } from '../utils/customerDielineOutline';
import {
  buildBleedPathFromCutPath,
  DIELINE_BLEED_MITER_LIMIT,
  splitDielineArcsForRendering,
} from '../utils/dielineBleedPath';
import { getDielinePanels, type DielinePanelBounds } from '../utils/dielineLayout';
import { getVisibleTrimEdgesByPanelId } from '../utils/dielinePanelTrimEdges';
import {
  dropGeneralSelfIntersectionLoops,
  dropSelfIntersectionLoops,
} from '../utils/foldingCartonBleed';
import { getFoldingCartonGeometryForStyle } from '../utils/foldingCartonStyleGeometry';
import { getRenderedDielinePanels } from '../utils/flatBottomPouchDieline';
import { getMailerToolGeometry } from '../utils/mailerboxToolDielineData';
import { buildShoppingBagGeometry } from '../utils/shoppingBagDielineData';
import {
  controlYForQuadraticMidpoint,
  getAngledBottomRayPairs,
  getStandUpBottomHeatSeal,
} from '../utils/standUpBottomHeatSeal';
import { getStickPackBackSealMm, getStickPackEndSealMm } from '../utils/stickPackSeals';
import {
  getAddOnCenterX,
  getStickPackTearNotchPoints,
  getTearNotchOutline,
  type StickPackTearNotchPoint,
} from '../utils/addOnPositioning';
import {
  getZipperHalfSpanMm,
  isStandardGeometryZipperAddOn,
  isZipperAddOn,
} from '../utils/zipperHalfSpan';
import { getAddOn } from '../utils/addOnLabels';
import { mmToInches } from '../utils/inchFractions';

const SVG_NS = 'http://www.w3.org/2000/svg';
const dimensionFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const annotationColor = '#374151';
const margin = CUSTOMER_DIELINE_BLEED_MM * DIELINE_BLEED_MITER_LIMIT + 1;

export function formatDimension(mm: number, unit: SizeUnit): string {
  return `${dimensionFormat.format(unit === 'mm' ? mm : mmToInches(mm))} ${unit === 'mm' ? 'mm' : 'in'}`;
}

function append<K extends keyof SVGElementTagNameMap>(
  parent: SVGElement,
  tag: K,
  attributes: Record<string, string | number>,
  text?: string,
): SVGElementTagNameMap[K] {
  const element = parent.ownerDocument.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  parent.appendChild(element);
  return element;
}

function addPath(parent: SVGElement, d: string): void {
  append(parent, 'path', { d: splitDielineArcsForRendering(d) });
}

function offsetBleed(cutPath: string): string {
  return dropGeneralSelfIntersectionLoops(
    dropSelfIntersectionLoops(buildBleedPathFromCutPath(cutPath, CUSTOMER_DIELINE_BLEED_MM, [])),
  );
}

function cutTearNotch(group: SVGGElement, { edge, x, y }: StickPackTearNotchPoint): void {
  const outline = getTearNotchOutline(edge);
  const [[startX, startY], , , , [endX, endY]] = outline;
  const d = outline
    .map(([dx, dy], index) => `${index === 0 ? 'M' : 'L'}${x + dx},${y + dy}`)
    .join(' ');
  append(group, 'path', { d: `${d} Z`, fill: '#ffffff', stroke: 'none' });
  append(group, 'line', {
    x1: x + startX,
    y1: y + startY,
    x2: x + endX,
    y2: y + endY,
    stroke: '#ffffff',
    'stroke-width': 0.8,
  });
  append(group, 'path', { d, stroke: '#f63be3' });
}

function drawAccessories(
  parent: SVGGElement,
  panel: DielinePanelBounds,
  product: ProductConfig,
): void {
  if (
    (panel.id !== 'front' && panel.id !== 'back') ||
    panel.label === 'BACK SEAL' ||
    !product.addOns.length
  ) {
    return;
  }
  const { addOns, addOnConfigs, width } = product;
  const { zipper, tearNotch, roundHangHole, euroHangHole, valve } = addOnConfigs;
  const group = append(parent, 'g', { transform: `translate(${panel.x},${panel.y})` });
  const zipperType = addOns.find(isZipperAddOn);
  if (zipperType && (zipperType !== 'pocket_zipper' || panel.id === (zipper.side ?? 'front'))) {
    const half = getZipperHalfSpanMm(product.type, zipperType);
    for (const [y, color] of [
      [zipper.y - half, '#35d4e5'],
      [zipper.y + half, '#a23bf6'],
    ] as const) {
      append(group, 'line', { x1: 0, x2: width, y1: y, y2: y, stroke: color });
    }
    append(group, 'line', {
      x1: 0,
      x2: width,
      y1: zipper.y,
      y2: zipper.y,
      stroke: '#a23bf6',
      'stroke-dasharray': '1 1',
    });
  }
  if (addOns.includes('tear_notch')) {
    const points =
      product.type === 'Stick Pack'
        ? getStickPackTearNotchPoints(addOnConfigs, width, product.height)
        : [
            { edge: 'left' as const, x: 0, y: tearNotch.y },
            { edge: 'right' as const, x: width, y: tearNotch.y },
          ];
    for (const point of points) {
      cutTearNotch(group, point);
    }
  }
  if (addOns.includes('round_hang_hole')) {
    append(group, 'circle', {
      cx: getAddOnCenterX('roundHangHole', addOnConfigs, width),
      cy: roundHangHole.y,
      r: roundHangHole.diameter / 2,
      stroke: '#f66a3b',
    });
  }
  if (addOns.includes('euro_hang_hole')) {
    const x = getAddOnCenterX('euroHangHole', addOnConfigs, width);
    const { y, width: w, totalHeight, baseHeight } = euroHangHole;
    const r = baseHeight / 2;
    const bump = totalHeight - baseHeight;
    const left = x - w / 2;
    const right = x + w / 2;
    // Geometry from the shared EuroHole shape.
    append(group, 'path', {
      stroke: '#f66a3b',
      d: `M ${left + r} ${y + r} L ${right - r} ${y + r} A ${r} ${r} 0 0 0 ${right} ${y} A ${r} ${r} 0 0 0 ${right - r} ${y - r} L ${x + bump} ${y - r} A ${bump} ${bump} 0 0 0 ${x - bump} ${y - r} L ${left + r} ${y - r} A ${r} ${r} 0 0 0 ${left} ${y} A ${r} ${r} 0 0 0 ${left + r} ${y + r} Z`,
    });
  }
  if (addOns.includes('valve') && panel.id === (valve.side ?? 'front')) {
    append(group, 'circle', {
      cx: getAddOnCenterX('valve', addOnConfigs, width),
      cy: valve.y,
      r: valve.diameter / 2,
      stroke: '#ffbb00',
    });
  }
}

function drawSeals(parent: SVGGElement, panel: DielinePanelBounds, product: ProductConfig): void {
  const { type, sealMarginMm: seal, sealType } = product;
  const { width: w, height: h } = panel;
  if (type === 'Stick Pack') {
    return;
  }
  const group = append(parent, 'g', { transform: `translate(${panel.x},${panel.y})` });
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    append(group, 'line', { x1, y1, x2, y2 });
  const band = () =>
    append(group, 'rect', { x: seal, y: seal, width: w - 2 * seal, height: h - 2 * seal });
  if (type === 'Flat Pouch') {
    band();
    return;
  }
  if (type === 'Flat Bottom Pouch') {
    if (panel.id === 'bottom') {
      band();
    } else {
      line(seal, 0, seal, h - seal);
      line(w - seal, 0, w - seal, h - seal);
      line(seal, h - seal, w - seal, h - seal);
    }
    return;
  }
  if (panel.id === 'gusset') {
    if (sealType !== 'plowBottom') {
      band();
    }
    if (sealType === 'uBottom') {
      const half = h / 2;
      const top = controlYForQuadraticMidpoint(half, seal);
      const bottom = controlYForQuadraticMidpoint(half, h - seal);
      addPath(
        group,
        `M ${seal} ${half} Q ${w / 2} ${top} ${w - seal} ${half} Q ${w / 2} ${bottom} ${seal} ${half}`,
      );
      return;
    }
    for (const [start, end] of getAngledBottomRayPairs(w, seal, h / 2)) {
      line(start, h / 2, end, 0);
      line(start, h / 2, end, h);
    }
    line(0, h / 2, w, h / 2);
    return;
  }
  const sealBottom = sealType === 'plowBottom' ? h : h - seal;
  line(seal, 0, seal, sealBottom);
  line(w - seal, 0, w - seal, sealBottom);
  const { straight, curve, diagonals } = getStandUpBottomHeatSeal(
    w,
    h,
    seal,
    product.bottomGusset,
    sealType,
  );
  for (const { from, to } of [...(straight ? [straight] : []), ...diagonals]) {
    line(from.x, from.y, to.x, to.y);
  }
  if (curve) {
    const { from, control, to } = curve;
    addPath(group, `M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}`);
  }
}

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

function drawEyeMarks(parent: SVGElement, panels: DielinePanelBounds[], product: ProductConfig) {
  const front = panels[0]!;
  const back = panels.at(-1)!;
  const sides =
    product.eyeMarkPosition === 'both'
      ? [front, back]
      : product.eyeMarkPosition === 'left'
        ? [front]
        : [back];
  for (const panel of sides) {
    const sealLaneWidth =
      product.type === 'Flat Pouch' ? Math.min(product.sealMarginMm, panel.width / 2) : panel.width;
    const width = Math.min(sealLaneWidth, getStickPackBackSealMm(product.width));
    const height = Math.min(panel.height, 5);
    append(parent, 'rect', {
      x: panel === front ? panel.x1 : panel.x2 - width,
      y: product.filmFeedDirection === 'bottom-to-top' ? panel.y1 : panel.y2 - height,
      width,
      height,
      fill: '#000000',
      stroke: 'none',
      'data-stick-pack-eye-mark': 'true',
    });
  }
}

/** The preview and the PDF use this same vector net. One SVG user unit equals one mm. */
export function buildCustomerDielineSvg(
  config: DielineConfig,
  doc: Document,
  { annotations = true }: { annotations?: boolean } = {},
): SVGSVGElement {
  const error = validateDielineConfig(config);
  if (error) {
    throw new Error(error.message);
  }
  const product = toGeometryProduct(config);
  const template = getTemplate(config.templateId);
  const paper = template.axes.includes('length');
  const svg = doc.createElementNS(SVG_NS, 'svg');
  append(svg, 'title', {}, `${template.label} dieline`);
  const lines = append(svg, 'g', {
    fill: 'none',
    'stroke-width': 0.5,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  const bleed = append(lines, 'g', { 'data-guide': 'bleed', stroke: colors.bleed });
  const cut = append(lines, 'g', { 'data-guide': 'cut', stroke: colors.trim });
  const fold = append(lines, 'g', {
    'data-guide': paper ? 'fold' : 'seal',
    stroke: colors.crease,
    'stroke-dasharray': '1 1',
  });
  const accessories = append(lines, 'g', { 'data-guide': 'accessories', stroke: colors.trim });
  const dimensions = append(svg, 'g', {
    'data-guide': 'dimensions',
    fill: annotationColor,
    'font-family': 'Helvetica',
    'font-size': 4.6,
  });
  let bounds: Bounds;
  if (paper) {
    const { width: length, height: width, bottomGusset: height, boardThicknessMm } = product;
    const geometry =
      product.type === 'Mailerbox'
        ? getMailerToolGeometry(length, width, height, boardThicknessMm)
        : product.type === 'Shopping Bag'
          ? buildShoppingBagGeometry(length, width, height)
          : getFoldingCartonGeometryForStyle(product.foldingCartonStyle, length, width, height);
    bounds = geometry.bounds;
    addPath(
      bleed,
      product.type === 'Folding Carton' && 'outerBleedPath' in geometry
        ? geometry.outerBleedPath
        : offsetBleed(geometry.cutPaths[0]!),
    );
    for (const path of geometry.cutPaths) {
      addPath(cut, path);
    }
    if ('slots' in geometry) {
      for (const slot of geometry.slots) {
        addPath(cut, slot);
      }
    }
    if ('holePaths' in geometry) {
      for (const hole of geometry.holePaths) {
        addPath(cut, hole);
      }
    }
    for (const [x1, y1, x2, y2] of geometry.creaseLines) {
      addPath(fold, `M${x1},${y1} L${x2},${y2}`);
    }
  } else {
    const flatBottom = product.type === 'Flat Bottom Pouch';
    const cutGussets = flatBottom && product.addOns.some(isStandardGeometryZipperAddOn);
    const panels = getRenderedDielinePanels(
      getDielinePanels({
        productType: product.type,
        width: product.width,
        height: product.height,
        gusset: product.bottomGusset,
        rollstockFormat: product.rollstockFormat,
      }),
      {
        productType: product.type,
        hasStandardZipper: cutGussets,
        standardZipperY: product.addOnConfigs.zipper.y,
        gussetTopY: product.addOnConfigs.zipper.gussetTopY,
      },
    ).filter((panel) => panel.width > 0 && panel.height > 0);
    bounds = {
      minX: Math.min(...panels.map((panel) => panel.x1)),
      minY: Math.min(...panels.map((panel) => panel.y1)),
      maxX: Math.max(...panels.map((panel) => panel.x2)),
      maxY: Math.max(...panels.map((panel) => panel.y2)),
    };
    const edges = getVisibleTrimEdgesByPanelId(panels);
    if (cutGussets) {
      edges.front.left = true;
      edges.back.left = true;
      if (edges.leftGusset) {
        edges.leftGusset.right = false;
      }
      if (edges.rightGusset) {
        edges.rightGusset.right = false;
      }
    }
    const clearFilm = flatBottom && product.pouchPrinting === 'three_side';
    for (const outline of customerPanelOutlines(panels)) {
      addPath(bleed, offsetBleed(outline));
    }
    for (const panel of panels) {
      const { x1, y1, x2, y2 } = panel;
      const visible = edges[panel.id];
      const clearPanel = clearFilm && (panel.id === 'leftGusset' || panel.id === 'rightGusset');
      if (clearPanel) {
        const background = append(svg, 'rect', {
          x: x1,
          y: y1,
          width: panel.width,
          height: panel.height,
          fill: '#c7c9ca',
          'data-clear-film': 'true',
        });
        svg.insertBefore(background, lines);
      }
      if (visible.top) {
        addPath(cut, `M${x1},${y1} H${x2}`);
      }
      if (visible.right) {
        addPath(cut, `M${x2},${y1} V${y2}`);
      }
      if (visible.bottom) {
        addPath(cut, `M${x1},${y2} H${x2}`);
      }
      if (visible.left) {
        addPath(cut, `M${x1},${y1} V${y2}`);
      }
      drawSeals(fold, panel, product);
      drawAccessories(accessories, panel, product);
      if (annotations) {
        const label = clearPanel ? 'Clear Film (No printing)' : panel.label;
        append(
          dimensions,
          'text',
          {
            x: panel.cx,
            y: panel.cy,
            'text-anchor': 'middle',
            'font-size': Math.min(4.6, (panel.width * 1.6) / label.length),
          },
          label,
        );
      }
    }
    if (product.type === 'Stick Pack') {
      const endSeal = getStickPackEndSealMm(product);
      const y =
        product.stickPackSealedEnd === 'top' ? bounds.minY + endSeal : bounds.maxY - endSeal;
      append(fold, 'line', { x1: bounds.minX, x2: bounds.maxX, y1: y, y2: y });
    }
    if (product.rollstockFormat && annotations) {
      drawEyeMarks(accessories, panels, product);
    }
  }

  const captions = template.axes.map(
    (axis) =>
      `${axis.charAt(0).toUpperCase()}${axis.slice(1)} ${formatDimension(config.dimensionsMm[axis]!, config.sizeUnit)}`,
  );
  const f = (mm: number) => formatDimension(mm, config.sizeUnit);
  if (!paper) {
    captions.push(
      product.type === 'Stick Pack'
        ? `${product.stickPackSealedEnd === 'top' ? 'Top' : 'Bottom'} seal ${f(getStickPackEndSealMm(product))}`
        : `Seal ${f(product.sealMarginMm)}`,
    );
  }
  for (const option of product.addOns) {
    const { configKey, label } = getAddOn(option);
    const position = product.addOnConfigs[configKey];
    const measurement =
      product.type === 'Stick Pack'
        ? `from left ${f(product.addOnConfigs.tearNotch.x ?? product.width / 2)}`
        : `from top ${f(position.y)}`;
    captions.push(`${label} ${measurement}`);
  }
  const captionHeight = captions.length * 6 + 4;
  if (annotations) {
    captions.forEach((caption, index) =>
      append(dimensions, 'text', { x: bounds.minX, y: bounds.maxY + 10 + 6 * index }, caption),
    );
  }
  const width = Math.max(95, bounds.maxX - bounds.minX + margin * 2);
  const height = bounds.maxY - bounds.minY + margin * 2 + captionHeight;
  svg.setAttribute('viewBox', `${bounds.minX - margin} ${bounds.minY - margin} ${width} ${height}`);
  svg.setAttribute('width', `${width}mm`);
  svg.setAttribute('height', `${height}mm`);
  return svg;
}
