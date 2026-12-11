import type { AddOnType, ProductType } from '../types';

export type ZipperAddOnType = Extract<
  AddOnType,
  'standard_zipper' | 'pocket_zipper' | 'powder_proof_zipper'
>;

export function isZipperAddOn(addOn: AddOnType): addOn is ZipperAddOnType {
  return isStandardGeometryZipperAddOn(addOn) || addOn === 'pocket_zipper';
}

export function isStandardGeometryZipperAddOn(addOn: AddOnType): boolean {
  return addOn === 'standard_zipper' || addOn === 'powder_proof_zipper';
}

export const ZIPPER_BAND_HEIGHT_MM = 13;

export function getZipperHalfSpanMm(
  productType?: ProductType,
  zipperType?: ZipperAddOnType,
): number {
  if (productType === 'Flat Bottom Pouch' && zipperType === 'pocket_zipper') {
    return 21 / 2;
  }
  return ZIPPER_BAND_HEIGHT_MM / 2;
}
