import type { ProductConfig, RollstockFormat } from '../types';

export function getStickPackBackSealMm(widthMm: number, format?: RollstockFormat): number {
  if (format === 'pillow-pouch') {
    return 15;
  }
  if (format === 'stick-pack') {
    return 10;
  }
  return widthMm > 40 ? 10 : 5;
}

export function requiresWideStickPackEndSeal(product: { width: number; height: number }): boolean {
  return product.width > 210 || product.height > 210;
}

export function getStickPackEndSealMm(
  product: Pick<ProductConfig, 'width' | 'height' | 'stickPackEndSealMm' | 'rollstockFormat'>,
): number {
  if (product.rollstockFormat === 'pillow-pouch') {
    return 10;
  }
  if (product.rollstockFormat === 'stick-pack') {
    return 6;
  }
  return requiresWideStickPackEndSeal(product) || product.stickPackEndSealMm === 10 ? 10 : 8;
}
