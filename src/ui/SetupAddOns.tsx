import { getTemplate, toGeometryProduct, type DielineConfig } from '../core/config';
import { getAddOn } from '../utils/addOnLabels';
import { isZipperAddOn } from '../utils/zipperHalfSpan';
import type { AddOnType, ProductAddOnConfigs } from '../types';
import { DimensionField } from './DimensionField';

const roundSizes = [7, 8, 10];
const euroSizes = [
  [28, 6, 5],
  [25, 9, 6],
  [30, 9, 6],
] as const;
const sizeLabels = ['Small', 'Standard', 'Large'];

export default function SetupAddOns({
  config,
  onChange,
}: {
  config: DielineConfig;
  onChange: (config: DielineConfig) => void;
}) {
  const { addOns: available } = getTemplate(config.templateId);
  if (!available.length) {
    return null;
  }
  const { sizeUnit, structuralOptions: options } = config;
  const { addOns, addOnConfigs: configs } = options;
  const product = toGeometryProduct(config);
  const update = <K extends keyof ProductAddOnConfigs>(
    id: K,
    patch: Partial<ProductAddOnConfigs[K]>,
  ) =>
    onChange({
      ...config,
      structuralOptions: {
        ...options,
        addOnConfigs: { ...configs, [id]: { ...configs[id], ...patch } },
      },
    });
  const toggle = (id: AddOnType) => {
    const without = addOns.filter(
      (option) => option !== id && (!isZipperAddOn(id) || !isZipperAddOn(option)),
    );
    onChange({
      ...config,
      structuralOptions: { ...options, addOns: addOns.includes(id) ? without : [...without, id] },
    });
  };

  function fields(id: AddOnType) {
    if (isZipperAddOn(id)) {
      return (
        <>
          {id === 'pocket_zipper' && (
            <label className="setup-control">
              Pocket zipper side
              <select
                className="customer-field"
                value={configs.zipper.side ?? 'front'}
                onChange={(event) =>
                  update('zipper', { side: event.target.value === 'back' ? 'back' : 'front' })
                }
              >
                <option value="front">Front</option>
                <option value="back">Back</option>
              </select>
            </label>
          )}
          <DimensionField
            label="Zipper centre from top"
            sizeUnit={sizeUnit}
            valueMm={configs.zipper.y}
            onChange={(y) => update('zipper', { y })}
          />
        </>
      );
    }
    switch (id) {
      case 'tear_notch':
        return product.type === 'Stick Pack' ? (
          <>
            <label className="setup-control">
              Tear notch edge
              <select
                className="customer-field"
                value={
                  configs.tearNotch.bothEnds
                    ? 'both'
                    : configs.tearNotch.y > product.height / 2
                      ? 'bottom'
                      : 'top'
                }
                onChange={(event) =>
                  update('tearNotch', {
                    y: event.target.value === 'bottom' ? product.height : 0,
                    bothEnds: event.target.value === 'both',
                  })
                }
              >
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
                <option value="both">Both</option>
              </select>
            </label>
            <DimensionField
              label="Tear notch from left"
              sizeUnit={sizeUnit}
              valueMm={configs.tearNotch.x ?? product.width / 2}
              onChange={(x) => update('tearNotch', { x })}
            />
          </>
        ) : (
          <DimensionField
            label="Tear notch from top"
            sizeUnit={sizeUnit}
            valueMm={configs.tearNotch.y}
            onChange={(y) => update('tearNotch', { y })}
          />
        );
      case 'round_hang_hole':
        return (
          <>
            <label className="setup-control">
              Round hang hole size
              <select
                className="customer-field"
                value={configs.roundHangHole.diameter}
                onChange={(event) =>
                  update('roundHangHole', { diameter: Number(event.target.value) })
                }
              >
                {roundSizes.map((value, index) => (
                  <option key={value} value={value}>
                    {sizeLabels[index]} ({value} mm)
                  </option>
                ))}
              </select>
            </label>
            <DimensionField
              label="Round hang hole from top"
              sizeUnit={sizeUnit}
              valueMm={configs.roundHangHole.y}
              onChange={(y) => update('roundHangHole', { y })}
            />
          </>
        );
      case 'euro_hang_hole':
        return (
          <>
            <label className="setup-control">
              Euro hang hole size
              <select
                className="customer-field"
                value={euroSizes.findIndex(
                  ([width, height]) =>
                    width === configs.euroHangHole.width &&
                    height === configs.euroHangHole.totalHeight,
                )}
                onChange={(event) => {
                  const size = euroSizes[Number(event.target.value)];
                  if (size) {
                    const [width, totalHeight, baseHeight] = size;
                    update('euroHangHole', { width, totalHeight, baseHeight });
                  }
                }}
              >
                {euroSizes.map(([width, height], index) => (
                  <option key={width} value={index}>
                    {sizeLabels[index]} ({width} × {height} mm)
                  </option>
                ))}
              </select>
            </label>
            <DimensionField
              label="Euro hang hole from top"
              sizeUnit={sizeUnit}
              valueMm={configs.euroHangHole.y}
              onChange={(y) => update('euroHangHole', { y })}
            />
          </>
        );
      case 'valve':
        return (
          <>
            <label className="setup-control">
              Valve side
              <select
                className="customer-field"
                value={configs.valve.side ?? 'front'}
                onChange={(event) =>
                  update('valve', { side: event.target.value === 'back' ? 'back' : 'front' })
                }
              >
                <option value="front">Front</option>
                <option value="back">Back</option>
              </select>
            </label>
            <DimensionField
              label="Valve centre from top"
              sizeUnit={sizeUnit}
              valueMm={configs.valve.y}
              onChange={(y) => update('valve', { y })}
            />
          </>
        );
    }
  }

  return (
    <section className="setup-block" aria-label="Add-ons">
      <div className="setup-section-heading">
        <h2>Add-ons</h2>
        <span className="add-on-count">{addOns.length} selected</span>
      </div>
      <div className="add-on-options">
        {available.map((id) => {
          const active = addOns.includes(id);
          const chevron =
            id === 'pocket_zipper' || id === 'euro_hang_hole' || id === 'round_hang_hole';
          return (
            <div className="add-on-row" key={id}>
              <button
                type="button"
                className="add-on-option"
                aria-pressed={active}
                aria-expanded={chevron ? active : undefined}
                onClick={() => toggle(id)}
              >
                <span className="add-on-check" aria-hidden="true">
                  {active ? '✓' : ''}
                </span>
                <span>{getAddOn(id).label}</span>
                {chevron && <span className="editor-chevron" aria-hidden="true" />}
              </button>
              {active && (
                <div className="add-on-dimensions" key={sizeUnit}>
                  {fields(id)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
