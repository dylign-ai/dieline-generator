// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createDielineConfig, templates } from './config';
import { buildCustomerDielineSvg } from './drawing';

describe('vector drawing', () => {
  it.each(templates)('builds a labeled physical-size dieline for $label', ({ id }) => {
    const config = createDielineConfig(id);
    const svg = buildCustomerDielineSvg(config, document);
    const [, , width, height] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(svg.getAttribute('width')).toBe(`${width}mm`);
    expect(svg.getAttribute('height')).toBe(`${height}mm`);
    expect(svg.querySelector('[data-guide="cut"] path')).not.toBeNull();
    expect(svg.querySelector('[data-guide="bleed"] path')).not.toBeNull();
    expect(svg.querySelector('[data-guide="dimensions"] text')).not.toBeNull();
    expect(svg.querySelector('image, foreignObject')).toBeNull();
    expect(svg.outerHTML).not.toMatch(/(?:NaN|Infinity)/);
  });

  it('keeps the cut geometry unchanged when only the display unit changes', () => {
    const config = createDielineConfig('flat-pouch');
    const draw = () => buildCustomerDielineSvg(config, document);
    const inches = draw();
    config.sizeUnit = 'mm';
    const millimetres = draw();
    expect(inches.querySelector('[data-guide="cut"]')?.innerHTML).toBe(
      millimetres.querySelector('[data-guide="cut"]')?.innerHTML,
    );
    expect(millimetres.textContent).toContain('76.20 mm');
  });

  it('distinguishes the clear side gussets and applies the chosen zipper to the developed net', () => {
    const config = createDielineConfig('flat-bottom-pouch');
    const draw = () => buildCustomerDielineSvg(config, document);
    const threeSide = draw();
    expect(threeSide.querySelectorAll('[data-clear-film]')).toHaveLength(2);
    config.structuralOptions.pouchPrinting = 'five_side';
    expect(draw().querySelectorAll('[data-clear-film]')).toHaveLength(0);
    config.structuralOptions.addOns = ['pocket_zipper'];
    const pocket = draw();
    expect(pocket.querySelector('[data-guide="cut"]')?.innerHTML).toBe(
      threeSide.querySelector('[data-guide="cut"]')?.innerHTML,
    );
    expect(pocket.querySelectorAll('[data-guide="accessories"] line')).toHaveLength(3);
    config.structuralOptions.addOns = ['standard_zipper'];
    expect(draw().querySelector('[data-guide="cut"]')?.innerHTML).not.toBe(
      threeSide.querySelector('[data-guide="cut"]')?.innerHTML,
    );
  });

  it('exports the handle holes and the selected carton bottom cuts', () => {
    const shoppingBag = buildCustomerDielineSvg(createDielineConfig('shopping-bag'), document);
    expect(shoppingBag.querySelectorAll('[data-guide="cut"] path').length).toBeGreaterThan(4);
    const config = createDielineConfig('folding-carton-tuck-end');
    const cuts = (style: typeof config.structuralOptions.boxStyle) => {
      config.structuralOptions.boxStyle = style;
      return buildCustomerDielineSvg(config, document).querySelector('[data-guide="cut"]')
        ?.innerHTML;
    };
    expect(new Set([cuts('double_tuck'), cuts('auto_lock'), cuts('snap_lock')]).size).toBe(3);
  });

  it('uses the selected rollstock repeat and keeps eye marks on the annotated page', () => {
    const config = createDielineConfig('rollstock');
    const flat = buildCustomerDielineSvg(config, document);
    expect(flat.querySelectorAll('[data-stick-pack-eye-mark]')).toHaveLength(1);
    config.structuralOptions.rollstockFormat = 'pillow-pouch';
    config.structuralOptions.eyeMarkPosition = 'both';
    const pillow = buildCustomerDielineSvg(config, document);
    expect(pillow.querySelectorAll('[data-stick-pack-eye-mark]')).toHaveLength(2);
    expect(pillow.getAttribute('width')).not.toBe(flat.getAttribute('width'));
    expect(
      buildCustomerDielineSvg(config, document, { annotations: false }).querySelector(
        '[data-stick-pack-eye-mark]',
      ),
    ).toBeNull();
  });
});
