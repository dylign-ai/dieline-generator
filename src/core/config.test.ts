import { describe, expect, it } from 'vitest';
import {
  createDielineConfig,
  formatInputDimension,
  getStandardSizes,
  parseInputDimension,
  templates,
  toGeometryProduct,
  validateDielineConfig,
} from './config';

describe('standalone templates', () => {
  it('exposes the same eight product categories as the simple designer', () => {
    expect(templates.map(({ productType }) => productType)).toEqual([
      'Stand-up Pouch',
      'Flat Bottom Pouch',
      'Flat Pouch',
      'Stick Pack',
      'Mailerbox',
      'Folding Carton',
      'Shopping Bag',
      'Rollstock',
    ]);
    for (const { id } of templates) {
      expect(validateDielineConfig(createDielineConfig(id))).toBeNull();
    }
  });

  it('preserves the dimensions of the original five templates', () => {
    const original = [
      'stand-up-pouch-k-seal',
      'flat-pouch',
      'stick-pack-top-seal',
      'folding-carton-tuck-end',
      'mailer-box',
    ] as const;
    expect(original.map((id) => createDielineConfig(id).dimensionsMm)).toEqual([
      { width: 152.4, height: 279.4, gusset: 76.2 },
      { width: 76.2, height: 101.6 },
      { width: 50.8, height: 158.75 },
      { length: 76.2, width: 76.2, height: 101.6 },
      { length: 304.8, width: 228.6, height: 101.6 },
    ]);
  });

  it('converts displayed units without rounding the underlying dimensions', () => {
    expect(parseInputDimension('1.5', 'inch')).toBeCloseTo(38.1, 10);
    expect(parseInputDimension('101.6', 'mm')).toBe(101.6);
    expect(formatInputDimension(101.6, 'inch')).toBe('4');
    expect(formatInputDimension(101.6, 'mm')).toBe('101.6');
    for (const input of ['', '0', '-1', 'Infinity', '1e2', '0x10', '12mm']) {
      expect(parseInputDimension(input, 'mm')).toBeNaN();
    }
  });

  it('rejects invalid individual and combined dimensions at the existing limits', () => {
    const stick = createDielineConfig('stick-pack-top-seal');
    stick.dimensionsMm.width = 40;
    expect(validateDielineConfig(stick)).toBeNull();
    stick.dimensionsMm.width = 39;
    expect(validateDielineConfig(stick)?.field).toBe('width');
    stick.dimensionsMm.width = Number.NaN;
    expect(validateDielineConfig(stick)?.field).toBe('width');

    const carton = createDielineConfig('folding-carton-tuck-end');
    carton.dimensionsMm = { length: 600, width: 200, height: 200 };
    expect(validateDielineConfig(carton)?.field).toBe('length');
  });

  it('validates zipper-specific dimensions and accessory placement', () => {
    const pouch = createDielineConfig('stand-up-pouch-k-seal');
    pouch.dimensionsMm.width = 59;
    expect(validateDielineConfig(pouch)).toBeNull();
    pouch.structuralOptions.addOns = ['standard_zipper'];
    expect(validateDielineConfig(pouch)?.field).toBe('width');
    pouch.dimensionsMm.width = 60;
    pouch.structuralOptions.addOnConfigs.zipper.y = 300;
    expect(validateDielineConfig(pouch)?.field).toBe('accessories');
  });

  it('provides product and film-format presets with physical measurements', () => {
    const pouch = createDielineConfig('flat-bottom-pouch');
    expect(getStandardSizes(pouch)[0]?.dimensions).toEqual(pouch.dimensionsMm);
    const bag = createDielineConfig('shopping-bag');
    expect(getStandardSizes(bag)[2]?.dimensions).toEqual(bag.dimensionsMm);
    const rollstock = createDielineConfig('rollstock');
    expect(getStandardSizes(rollstock)[1]?.dimensions).toEqual(rollstock.dimensionsMm);
    expect(toGeometryProduct(rollstock).type).toBe('Flat Pouch');
    rollstock.structuralOptions.rollstockFormat = 'pillow-pouch';
    expect(getStandardSizes(rollstock)[0]?.name).toBe('Nuts');
    expect(toGeometryProduct(rollstock)).toMatchObject({
      type: 'Stick Pack',
      rollstockFormat: 'pillow-pouch',
    });
  });

  it('keeps bag sizes and film repeats within their respective limits', () => {
    const flatBottom = createDielineConfig('flat-bottom-pouch');
    flatBottom.dimensionsMm = { width: 90, height: 600, gusset: 110 };
    expect(validateDielineConfig(flatBottom)?.field).toBe('height');
    flatBottom.dimensionsMm.gusset = 100;
    expect(validateDielineConfig(flatBottom)).toBeNull();
    const shoppingBag = createDielineConfig('shopping-bag');
    shoppingBag.dimensionsMm.width = 39;
    expect(validateDielineConfig(shoppingBag)?.field).toBe('width');
    shoppingBag.dimensionsMm.width = 40;
    expect(validateDielineConfig(shoppingBag)).toBeNull();
    const film = createDielineConfig('rollstock');
    film.dimensionsMm.height = 359;
    expect(validateDielineConfig(film)?.field).toBe('height');
    film.structuralOptions.rollstockFormat = 'pillow-pouch';
    expect(validateDielineConfig(film)).toBeNull();
  });
});
