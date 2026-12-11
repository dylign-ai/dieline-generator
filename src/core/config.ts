import type {
  AddOnType,
  EyeMarkPosition,
  FilmFeedDirection,
  FoldingCartonStyle,
  PouchPrinting,
  ProductAddOnConfigs,
  ProductConfig,
  ProductType,
  RollstockFormat,
  SealType,
  SizeUnit,
} from '../types';
import { sealWidthsMm, type SealWidthMm } from '../constants/productOptions';
import {
  FLAT_BOTTOM_POUCH_SIZE_PRESETS,
  FOLDING_CARTON_SIZE_PRESETS,
  MAILER_SIZE_PRESETS,
  PILLOW_POUCH_SIZE_PRESETS,
  SHOPPING_BAG_SIZE_PRESETS,
  STANDARD_POUCH_SIZE_PRESETS,
  STICK_PACK_SIZE_PRESETS,
  THREE_SIDE_SEAL_BAG_SIZE_PRESETS,
} from '../constants/sizePresets';
import { inchesToMm, mmToInches } from '../utils/inchFractions';
import {
  getFoldingCartonSheetDimensionLimits,
  getMailerBoxSheetDimensionLimits,
  getShoppingBagSheetDimensionLimits,
} from '../utils/paperProductSheetLimits';
import { validateDesignerAddOns } from '../utils/designerAddOnPlacement';
import { getAddOn } from '../utils/addOnLabels';
import { isZipperAddOn } from '../utils/zipperHalfSpan';

export type DimensionKey = 'length' | 'width' | 'height' | 'gusset';
export type Dimensions = { width: number; height: number; length?: number; gusset?: number };
type ProductGroup = 'Pouches' | 'Boxes' | 'Bags & Wrap' | 'Rollstock';
type Template = {
  id: string;
  label: string;
  productType: ProductType;
  group: ProductGroup;
  axes: readonly DimensionKey[];
  defaults: Dimensions;
  addOns: readonly AddOnType[];
  boardThicknessMm?: number;
};

const pouchAddOns = [
  'standard_zipper',
  'powder_proof_zipper',
  'tear_notch',
  'euro_hang_hole',
  'round_hang_hole',
] as const;
export const templates = [
  {
    id: 'stand-up-pouch-k-seal',
    label: 'Stand up Pouch',
    productType: 'Stand-up Pouch',
    group: 'Pouches',
    axes: ['width', 'height', 'gusset'],
    defaults: { width: 152.4, height: 279.4, gusset: 76.2 },
    addOns: [...pouchAddOns, 'valve'],
  },
  {
    id: 'flat-bottom-pouch',
    label: 'Flat Bottom Pouch',
    productType: 'Flat Bottom Pouch',
    group: 'Pouches',
    axes: ['width', 'height', 'gusset'],
    defaults: { width: 88.9, height: 184.15, gusset: 60.96 },
    addOns: [
      'standard_zipper',
      'pocket_zipper',
      'powder_proof_zipper',
      'tear_notch',
      'valve',
      'euro_hang_hole',
      'round_hang_hole',
    ],
  },
  {
    id: 'flat-pouch',
    label: 'Flat Pouch',
    productType: 'Flat Pouch',
    group: 'Pouches',
    axes: ['width', 'height'],
    defaults: { width: 76.2, height: 101.6 },
    addOns: pouchAddOns,
  },
  {
    id: 'stick-pack-top-seal',
    label: 'Stick Pack',
    productType: 'Stick Pack',
    group: 'Pouches',
    axes: ['width', 'height'],
    defaults: { width: 50.8, height: 158.75 },
    addOns: ['tear_notch'],
  },
  {
    id: 'mailer-box',
    label: 'Mailer Box',
    productType: 'Mailerbox',
    group: 'Boxes',
    axes: ['length', 'width', 'height'],
    defaults: { length: 304.8, width: 228.6, height: 101.6 },
    addOns: [],
    boardThicknessMm: 1.5,
  },
  {
    id: 'folding-carton-tuck-end',
    label: 'Folding Carton',
    productType: 'Folding Carton',
    group: 'Boxes',
    axes: ['length', 'width', 'height'],
    defaults: { length: 76.2, width: 76.2, height: 101.6 },
    addOns: [],
    boardThicknessMm: 0.4572,
  },
  {
    id: 'shopping-bag',
    label: 'Shopping Bag',
    productType: 'Shopping Bag',
    group: 'Bags & Wrap',
    axes: ['length', 'width', 'height'],
    defaults: { length: 254, width: 127, height: 330.2 },
    addOns: [],
  },
  {
    id: 'rollstock',
    label: 'Rollstock Film',
    productType: 'Rollstock',
    group: 'Rollstock',
    axes: ['width', 'height'],
    defaults: { width: 76.2, height: 101.6 },
    addOns: [],
  },
] as const satisfies readonly Template[];

export type TemplateId = (typeof templates)[number]['id'];
export type DielineConfig = {
  templateId: TemplateId;
  sizeUnit: SizeUnit;
  sizeMode: 'standard' | 'custom';
  dimensionsMm: Dimensions;
  structuralOptions: {
    sealWidthMm: SealWidthMm;
    endSealMm: 8 | 10;
    sealedEnd: 'top' | 'bottom';
    stickPackFormat: 'Single Pouch' | 'Roll Film';
    sealType: SealType;
    pouchPrinting: PouchPrinting;
    boxStyle: FoldingCartonStyle;
    rollstockFormat: RollstockFormat;
    eyeMarkPosition: EyeMarkPosition;
    filmFeedDirection: FilmFeedDirection;
    addOns: AddOnType[];
    addOnConfigs: ProductAddOnConfigs;
  };
};

export function getTemplate(id: TemplateId): Template {
  const template = templates.find((entry) => entry.id === id);
  if (!template) {
    throw new Error('Choose a supported packaging template.');
  }
  return template;
}

export function createDielineConfig(
  templateId: TemplateId,
  sizeUnit: SizeUnit = 'inch',
): DielineConfig {
  return {
    templateId,
    sizeUnit,
    sizeMode: 'standard',
    dimensionsMm: { ...getTemplate(templateId).defaults },
    structuralOptions: {
      sealWidthMm: 6,
      endSealMm: 8,
      sealedEnd: 'top',
      stickPackFormat: 'Single Pouch',
      sealType: 'kBottom',
      pouchPrinting: 'three_side',
      boxStyle: 'double_tuck',
      rollstockFormat: 'flat-pouch',
      eyeMarkPosition: 'right',
      filmFeedDirection: 'top-to-bottom',
      addOns: [],
      addOnConfigs: {
        zipper: { y: 30 },
        tearNotch: { y: templateId === 'stick-pack-top-seal' ? 0 : 15 },
        roundHangHole: { y: 12, diameter: 8 },
        euroHangHole: { y: 14, width: 25, totalHeight: 9, baseHeight: 6 },
        valve: { y: 60, side: 'front', diameter: 22 },
      },
    },
  };
}

type Preset = { width: number; height: number; gusset: number; inchLabel: string };
type StandardSize = { dimensions: Dimensions; name: string };

const productPresets = {
  'Stand-up Pouch': STANDARD_POUCH_SIZE_PRESETS,
  'Flat Bottom Pouch': FLAT_BOTTOM_POUCH_SIZE_PRESETS,
  'Flat Pouch': THREE_SIDE_SEAL_BAG_SIZE_PRESETS,
  'Stick Pack': STICK_PACK_SIZE_PRESETS,
  ['Mailerbox']: MAILER_SIZE_PRESETS,
  'Folding Carton': FOLDING_CARTON_SIZE_PRESETS,
} as const;

const rollstockPresets = {
  'flat-pouch': THREE_SIDE_SEAL_BAG_SIZE_PRESETS,
  'stick-pack': STICK_PACK_SIZE_PRESETS,
  'pillow-pouch': PILLOW_POUCH_SIZE_PRESETS,
};

export function getStandardSizes(config: DielineConfig): StandardSize[] {
  const template = getTemplate(config.templateId);
  if (template.productType === 'Shopping Bag') {
    return SHOPPING_BAG_SIZE_PRESETS.map(({ length, width, height, inchLabel }) => ({
      dimensions: { length, width, height },
      name: inchLabel.split(' - ')[0]!,
    }));
  }
  const rows: readonly Preset[] =
    template.productType === 'Rollstock'
      ? rollstockPresets[config.structuralOptions.rollstockFormat]
      : productPresets[template.productType];
  const paper = template.axes.includes('length');
  const withGusset = template.axes.includes('gusset');
  const visibleRows = paper && config.sizeUnit === 'inch' ? rows.slice(1) : rows;
  return visibleRows.map(({ width, height, gusset, inchLabel }) => ({
    dimensions: paper
      ? { length: width, width: height, height: gusset }
      : { width, height, ...(withGusset ? { gusset } : {}) },
    name: inchLabel.split(' - ')[0]!,
  }));
}

export function formatInputDimension(mm: number, unit: SizeUnit): string {
  return String(Number((unit === 'mm' ? mm : mmToInches(mm)).toFixed(unit === 'mm' ? 3 : 5)));
}

export function parseInputDimension(raw: string, unit: SizeUnit): number {
  const text = raw.trim();
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) {
    return Number.NaN;
  }
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) {
    return Number.NaN;
  }
  return unit === 'mm' ? value : inchesToMm(value);
}

export function toGeometryProduct(config: DielineConfig): ProductConfig {
  const template = getTemplate(config.templateId);
  const { width, height, length, gusset } = config.dimensionsMm;
  const options = config.structuralOptions;
  const { sealWidthMm, endSealMm, addOns, addOnConfigs } = options;
  const format =
    template.productType === 'Rollstock'
      ? options.rollstockFormat
      : template.productType === 'Stick Pack' && options.stickPackFormat === 'Roll Film'
        ? 'stick-pack'
        : undefined;
  const type =
    template.productType === 'Rollstock'
      ? format === 'flat-pouch'
        ? 'Flat Pouch'
        : 'Stick Pack'
      : template.productType;
  return {
    type,
    width: length ?? width,
    height: length === undefined ? height : width,
    bottomGusset: length === undefined ? (gusset ?? 0) : height,
    ...(template.boardThicknessMm === undefined
      ? {}
      : { boardThicknessMm: template.boardThicknessMm }),
    sealType: options.sealType,
    pouchPrinting: options.pouchPrinting,
    foldingCartonStyle: options.boxStyle,
    sealMarginMm: sealWidthMm,
    stickPackSealedEnd: format ? 'bottom' : options.sealedEnd,
    stickPackEndSealMm: endSealMm,
    ...(format
      ? {
          rollstockFormat: format,
          eyeMarkPosition: options.eyeMarkPosition,
          filmFeedDirection: options.filmFeedDirection,
        }
      : {}),
    addOns,
    addOnConfigs,
  };
}

export type Limit = { minMm: number; maxMm: number };
export type ValidationError = { field: DimensionKey | 'accessories'; message: string };

const stickPackLimits = { width: { minMm: 40, maxMm: 300 }, height: { minMm: 50, maxMm: 600 } };

export function getDielineLimits(config: DielineConfig): Partial<Record<DimensionKey, Limit>> {
  const product = toGeometryProduct(config);
  if (product.type === 'Stick Pack') {
    return product.rollstockFormat
      ? {
          width: { minMm: 1, maxMm: stickPackLimits.width.maxMm },
          height: { minMm: 1, maxMm: stickPackLimits.height.maxMm },
        }
      : stickPackLimits;
  }
  if (product.type === 'Shopping Bag') {
    const limits = getShoppingBagSheetDimensionLimits({
      lengthMm: product.width,
      widthMm: product.height,
      heightMm: product.bottomGusset,
    });
    return { length: limits.width, width: limits.gusset, height: limits.height };
  }
  if (product.type === 'Folding Carton' || product.type === 'Mailerbox') {
    const getLimits =
      product.type === 'Folding Carton'
        ? getFoldingCartonSheetDimensionLimits
        : getMailerBoxSheetDimensionLimits;
    const limits = getLimits({
      lengthMm: product.width,
      widthMm: product.height,
      heightMm: product.bottomGusset,
    });
    return { length: limits.width, width: limits.height, height: limits.gusset };
  }
  const zipper = product.addOns.some(isZipperAddOn);
  if (product.type === 'Flat Pouch') {
    return {
      width: { minMm: 40, maxMm: zipper ? 508 : 550 },
      height: { minMm: 40, maxMm: product.rollstockFormat ? 358 : zipper ? 560 : 716 - 1e-7 },
    };
  }
  if (product.type === 'Flat Bottom Pouch') {
    return {
      width: { minMm: zipper ? 70 : 80, maxMm: 400 },
      height: {
        minMm: zipper ? 150 : 110,
        maxMm: Math.min(zipper ? 590 : 620, 705.95 - product.bottomGusset - 1e-7),
      },
      gusset: { minMm: zipper ? 45 : 50, maxMm: Math.min(200, 705.95 - product.height - 1e-7) },
    };
  }
  return {
    width: { minMm: zipper ? 60 : 40, maxMm: product.sealType === 'kBottom' ? 550 : 380 },
    height: { minMm: 50, maxMm: 560 },
    gusset: { minMm: zipper ? 30 : 24, maxMm: 180 },
  };
}

export function validateDielineConfig(config: DielineConfig): ValidationError | null {
  const template = getTemplate(config.templateId);
  const limits = getDielineLimits(config);
  for (const field of template.axes) {
    const value = config.dimensionsMm[field];
    const limit = limits[field]!;
    if (value === undefined || !Number.isFinite(value) || value <= 0) {
      return { field, message: 'Enter a positive dimension.' };
    }
    if (value < limit.minMm - 1e-6 || value > limit.maxMm + 1e-6) {
      const format = (mm: number) => formatInputDimension(mm, config.sizeUnit);
      return {
        field,
        message: `Use ${format(limit.minMm)} to ${format(limit.maxMm)} ${config.sizeUnit} for this dimension.`,
      };
    }
  }

  const { addOns, addOnConfigs, sealWidthMm, endSealMm } = config.structuralOptions;
  if (
    addOns.some((addOn) => !template.addOns.includes(addOn)) ||
    addOns.filter(isZipperAddOn).length > 1 ||
    new Set(addOns).size !== addOns.length ||
    !sealWidthsMm.includes(sealWidthMm) ||
    (endSealMm !== 8 && endSealMm !== 10)
  ) {
    return { field: 'accessories', message: 'Choose options supported by this template.' };
  }
  for (const addOn of addOns) {
    if (
      Object.values(addOnConfigs[getAddOn(addOn).configKey]).some(
        (value) => typeof value === 'number' && (!Number.isFinite(value) || value < 0),
      )
    ) {
      return { field: 'accessories', message: 'Enter a valid accessory position and size.' };
    }
  }
  const error = validateDesignerAddOns(toGeometryProduct(config));
  return error ? { field: 'accessories', message: error } : null;
}
