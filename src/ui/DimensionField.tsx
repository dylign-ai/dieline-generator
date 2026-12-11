import { useId, useState } from 'react';
import { formatInputDimension, parseInputDimension } from '../core/config';
import type { SizeUnit } from '../types';

/** Standalone adaptation of the designer field, backed by a millimetre value. */
export function DimensionField({
  label,
  valueMm,
  sizeUnit,
  error,
  onChange,
  onCommit,
}: {
  label: string;
  valueMm: number;
  sizeUnit: SizeUnit;
  error?: string;
  onChange: (mm: number) => void;
  onCommit?: (mm: number) => void;
}) {
  const id = useId();
  const [input, setInput] = useState(() =>
    Number.isFinite(valueMm) ? formatInputDimension(valueMm, sizeUnit) : '',
  );
  return (
    <div className="dimension-field">
      <label htmlFor={id}>{label}</label>
      <div className="field-with-unit">
        <input
          id={id}
          className="customer-field"
          type="text"
          inputMode="decimal"
          value={input}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setInput(event.target.value);
            onChange(parseInputDimension(event.target.value, sizeUnit));
          }}
          onBlur={() => onCommit?.(parseInputDimension(input, sizeUnit))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            }
          }}
        />
        <span aria-hidden="true">{sizeUnit === 'inch' ? 'in' : 'mm'}</span>
      </div>
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
