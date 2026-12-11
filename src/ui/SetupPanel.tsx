import type { ReactNode } from 'react';
import {
  getTemplate,
  toGeometryProduct,
  type DielineConfig,
  type ValidationError,
} from '../core/config';
import { sealWidthsMm } from '../constants/productOptions';
import { requiresWideStickPackEndSeal } from '../utils/stickPackSeals';
import SetupAddOns from './SetupAddOns';
import SetupSize from './SetupSize';

type Choice<T> = { value: T; label: string; disabled?: boolean };

function Choices<T extends string | number>({
  label,
  value,
  options,
  onChange,
  stacked = false,
  help,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<Choice<T>>;
  onChange: (value: T) => void;
  stacked?: boolean;
  help?: ReactNode;
}) {
  return (
    <section className="setup-block">
      <div className="setup-section-heading setup-choice-heading">
        <h2>{label}</h2>
        {help && (
          <details className="setup-help">
            <summary aria-label={label + ' information'}>i</summary>
            <div className="setup-help-panel">{help}</div>
          </details>
        )}
      </div>
      <div className="setup-choices" data-stacked={stacked} role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className="editor-choice"
            aria-pressed={value === option.value}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}

const rollstockFormats = [
  { value: 'flat-pouch', label: 'Flat Pouch' },
  { value: 'stick-pack', label: 'Stick Pack' },
  { value: 'pillow-pouch', label: 'Pillow pouch' },
] as const;

const printing = [
  { value: 'three_side', label: '3-side' },
  { value: 'five_side', label: '5-side' },
] as const;

const boxStyles = [
  { value: 'double_tuck', label: 'Tuck Bottom' },
  { value: 'auto_lock', label: 'Auto Bottom' },
  { value: 'snap_lock', label: 'Snap Lock' },
] as const;

const bottoms = [
  { value: 'uBottom', label: 'Doyen' },
  { value: 'kBottom', label: 'K-Seal' },
  { value: 'plowBottom', label: 'Plow bottom' },
] as const;

const sealOrientation = [
  { value: 'top', label: 'Top seal' },
  { value: 'bottom', label: 'Bottom seal' },
] as const;

const eyeMarks = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'both', label: 'Both' },
] as const;

const feedDirections = [
  { value: 'top-to-bottom', label: 'Top to bottom' },
  { value: 'bottom-to-top', label: 'Bottom to top' },
] as const;

const sealChoices = [
  { value: sealWidthsMm[0], label: 'Narrow' },
  { value: sealWidthsMm[1], label: 'Standard' },
  { value: sealWidthsMm[2], label: 'Wide' },
] as const;

export default function SetupPanel({
  config,
  error,
  disabled,
  onChange,
}: {
  config: DielineConfig;
  error: ValidationError | null;
  disabled: boolean;
  onChange: (config: DielineConfig) => void;
}) {
  const template = getTemplate(config.templateId);
  const { structuralOptions: options } = config;
  const product = toGeometryProduct(config);
  const rollstock = template.productType === 'Rollstock';
  const stick = template.productType === 'Stick Pack';
  const stickFilm = stick && options.stickPackFormat === 'Roll Film';
  const requiresRollstock = stick && (product.width < 40 || product.height < 50);
  const paper = template.axes.includes('length');
  const change = <K extends keyof DielineConfig['structuralOptions']>(
    key: K,
    value: DielineConfig['structuralOptions'][K],
  ) => onChange({ ...config, structuralOptions: { ...options, [key]: value } });

  return (
    <aside id="packaging-setup" className="dieline-editor-setup" aria-label="Packaging setup">
      <fieldset disabled={disabled} className="setup-fields">
        {rollstock && (
          <Choices
            label="Rollstock format"
            options={rollstockFormats}
            value={options.rollstockFormat}
            onChange={(rollstockFormat) => {
              if (rollstockFormat !== options.rollstockFormat) {
                onChange({
                  ...config,
                  sizeMode: 'custom',
                  structuralOptions: { ...options, rollstockFormat },
                });
              }
            }}
            stacked
          />
        )}
        <SetupSize
          key={rollstock ? options.rollstockFormat : config.templateId}
          config={config}
          error={error}
          onChange={onChange}
        />

        {template.productType === 'Flat Bottom Pouch' && (
          <Choices
            label="Printing"
            options={printing}
            value={options.pouchPrinting}
            onChange={(value) => change('pouchPrinting', value)}
            help={
              <>
                <p>3-side prints the front, back, and bottom. Both side gussets stay clear.</p>
                <p>5-side prints the front, back, both side gussets, and bottom.</p>
              </>
            }
          />
        )}

        {template.productType === 'Folding Carton' && (
          <Choices
            label="Box style"
            options={boxStyles}
            value={options.boxStyle}
            onChange={(value) => change('boxStyle', value)}
          />
        )}

        {stick && (
          <Choices
            label="Packaging format"
            options={[
              { value: 'Single Pouch', label: 'Premade Pouch', disabled: requiresRollstock },
              { value: 'Roll Film', label: 'Rollstock' },
            ]}
            value={options.stickPackFormat}
            onChange={(value) => change('stickPackFormat', value)}
          />
        )}
        {stickFilm && requiresRollstock && (
          <p className="setup-note" role="status">
            This size is available as Rollstock only.
          </p>
        )}

        {stick && !stickFilm && (
          <>
            <Choices
              label="Seal orientation"
              options={sealOrientation}
              value={options.sealedEnd}
              onChange={(value) => change('sealedEnd', value)}
            />
            <Choices
              label="Seal width"
              options={[
                { value: 8, label: '8 mm', disabled: requiresWideStickPackEndSeal(product) },
                { value: 10, label: '10 mm' },
              ]}
              value={requiresWideStickPackEndSeal(product) ? 10 : options.endSealMm}
              onChange={(value) => change('endSealMm', value)}
            />
          </>
        )}

        {(rollstock || stickFilm) && (
          <Choices
            label="Eye mark position"
            options={eyeMarks}
            value={options.eyeMarkPosition}
            onChange={(value) => change('eyeMarkPosition', value)}
          />
        )}

        {stickFilm && (
          <Choices
            label="Film feed direction"
            options={feedDirections}
            value={options.filmFeedDirection}
            onChange={(value) => change('filmFeedDirection', value)}
          />
        )}

        <SetupAddOns config={config} onChange={onChange} />
        {error?.field === 'accessories' && (
          <p className="field-error" role="alert">
            {error.message}
          </p>
        )}

        {!paper && !stick && !rollstock && (
          <Choices
            label="Seal width"
            options={sealChoices}
            value={options.sealWidthMm}
            onChange={(value) => change('sealWidthMm', value)}
          />
        )}
        {template.productType === 'Stand-up Pouch' && (
          <Choices
            label="Bottom"
            options={bottoms}
            value={options.sealType}
            onChange={(value) => change('sealType', value)}
          />
        )}
        {rollstock && <p className="setup-note">The 3D preview shows the finished pouch format.</p>}
      </fieldset>
    </aside>
  );
}
