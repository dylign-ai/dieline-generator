import { useRef } from 'react';
import {
  formatInputDimension,
  getStandardSizes,
  getTemplate,
  type DielineConfig,
  type DimensionKey,
  type Dimensions,
  type ValidationError,
} from '../core/config';
import { DimensionField } from './DimensionField';

const axisLabels = { length: 'Length', width: 'Width', height: 'Height', gusset: 'Bottom gusset' };
const sizeModes = [
  { value: 'standard', label: 'Standard size' },
  { value: 'custom', label: 'Custom size' },
] as const;

export default function SetupSize({
  config,
  error,
  onChange,
}: {
  config: DielineConfig;
  error: ValidationError | null;
  onChange: (config: DielineConfig) => void;
}) {
  const { sizeUnit, sizeMode, dimensionsMm, structuralOptions } = config;
  const template = getTemplate(config.templateId);
  const presets = getStandardSizes(config);
  const matchingPreset = presets.findIndex(({ dimensions }) =>
    template.axes.every((axis) => dimensions[axis] === dimensionsMm[axis]),
  );
  const selectedPreset = presets[matchingPreset];
  const lastStandard = useRef<Dimensions | undefined>(presets[matchingPreset]?.dimensions);
  const lastCustom = useRef<Dimensions | undefined>(undefined);

  const presetLabel = (dimensions: Dimensions) => {
    const suffix = sizeUnit === 'inch' ? '"' : '';
    const physical = template.axes
      .map((axis) => `${formatInputDimension(dimensions[axis]!, sizeUnit)}${suffix}`)
      .join(' × ');
    return `${physical} (${sizeUnit})`;
  };

  const selectMode = (mode: DielineConfig['sizeMode']) => {
    if (mode === sizeMode) {
      return;
    }
    if (mode === 'standard') {
      lastCustom.current = dimensionsMm;
      onChange({
        ...config,
        sizeMode: mode,
        dimensionsMm: lastStandard.current ?? presets[0]!.dimensions,
      });
    } else {
      lastStandard.current = dimensionsMm;
      onChange({ ...config, sizeMode: mode, dimensionsMm: lastCustom.current ?? dimensionsMm });
    }
  };

  const updateDimension = (axis: DimensionKey, mm: number) => {
    onChange({ ...config, dimensionsMm: { ...dimensionsMm, [axis]: mm } });
  };
  const commitDimension = (axis: DimensionKey, mm: number) => {
    const dimensions = { ...dimensionsMm, [axis]: mm };
    const undersizeStick =
      template.productType === 'Stick Pack' &&
      ((dimensions.width > 0 && dimensions.width < 40) ||
        (dimensions.height > 0 && dimensions.height < 50));
    if (undersizeStick && structuralOptions.stickPackFormat !== 'Roll Film') {
      onChange({
        ...config,
        dimensionsMm: dimensions,
        structuralOptions: { ...structuralOptions, stickPackFormat: 'Roll Film' },
      });
    }
  };

  return (
    <section className="setup-block" aria-label="Size">
      <div className="setup-section-heading">
        <h2>Size</h2>
        <div className="segmented-control" role="group" aria-label="Size unit">
          {(['inch', 'mm'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              aria-pressed={unit === sizeUnit}
              onClick={() => onChange({ ...config, sizeUnit: unit })}
            >
              {unit}
            </button>
          ))}
        </div>
      </div>
      <div className="segmented-control size-mode" role="group" aria-label="Size type">
        {sizeModes.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === sizeMode}
            onClick={() => selectMode(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {sizeMode === 'standard' ? (
        <>
          <div className="standard-size-control">
            <div className="customer-field standard-size-display" aria-hidden="true">
              <span>{presetLabel(dimensionsMm)}</span>
              {selectedPreset && <span>{selectedPreset.name}</span>}
              <span className="editor-chevron" />
            </div>
            <select
              className="customer-field standard-size-select"
              aria-label="Standard size"
              value={matchingPreset}
              onChange={(event) => {
                const preset = presets[Number(event.target.value)];
                if (preset) {
                  onChange({ ...config, dimensionsMm: preset.dimensions });
                }
              }}
            >
              {matchingPreset < 0 && <option value={-1}>{presetLabel(dimensionsMm)}</option>}
              {presets.map(({ dimensions, name }, index) => (
                <option key={index} value={index}>
                  {presetLabel(dimensions)} · {name}
                </option>
              ))}
            </select>
          </div>
          {error && error.field !== 'accessories' && (
            <p className="field-error" role="alert">
              {error.message}
            </p>
          )}
        </>
      ) : (
        <div className="dimension-grid" key={sizeUnit}>
          {template.axes.map((axis) => (
            <DimensionField
              key={axis}
              label={axisLabels[axis]}
              sizeUnit={sizeUnit}
              valueMm={dimensionsMm[axis]!}
              error={error?.field === axis ? error.message : undefined}
              onChange={(mm) => updateDimension(axis, mm)}
              onCommit={(mm) => commitDimension(axis, mm)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
