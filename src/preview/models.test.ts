import { Box3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createDielineConfig, templates } from '../core/config';
import { createPreviewModel } from './models';

it.each(templates)('builds finite formed geometry for $label', ({ id }) => {
  const model = createPreviewModel(createDielineConfig(id));
  try {
    const size = new Box3().setFromObject(model.object).getSize(new Vector3()).toArray();
    expect(size.every((axis) => Number.isFinite(axis) && axis > 0)).toBe(true);
    expect(size[1]).toBeGreaterThan(40);
  } finally {
    model.dispose();
  }
});

it('responds to a change in configured physical dimensions', () => {
  const config = createDielineConfig('flat-pouch');
  const original = createPreviewModel(config);
  config.dimensionsMm.height *= 2;
  const resized = createPreviewModel(config);
  try {
    const height = (object: typeof original.object) =>
      new Box3().setFromObject(object).getSize(new Vector3()).y;
    expect(height(resized.object)).toBeCloseTo(2 * height(original.object), 3);
  } finally {
    original.dispose();
    resized.dispose();
  }
});

it('builds the carton variants and the centre-sealed film forms', () => {
  const carton = createDielineConfig('folding-carton-tuck-end');
  const rollstock = createDielineConfig('rollstock');
  const meshSizes = (config: typeof carton) => {
    const model = createPreviewModel(config);
    try {
      const size = new Box3().setFromObject(model.object).getSize(new Vector3());
      expect(size.toArray().every((value) => Number.isFinite(value) && value > 0)).toBe(true);
      return model.object.children.map((mesh) => mesh.type);
    } finally {
      model.dispose();
    }
  };
  for (const style of ['auto_lock', 'snap_lock'] as const) {
    carton.structuralOptions.boxStyle = style;
    expect(meshSizes(carton)).toContain('Mesh');
  }
  for (const format of ['stick-pack', 'pillow-pouch'] as const) {
    rollstock.structuralOptions.rollstockFormat = format;
    expect(meshSizes(rollstock)).toContain('Mesh');
  }
});
