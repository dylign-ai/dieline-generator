import { useEffect, useId, useRef, useState } from 'react';
import type { DielineDownloadFormat } from './useDielineDownload';

/** Keeps the website format picker's focus, Escape, and outside-click behavior. */
export default function DielineFormatPicker({
  disabled,
  busy,
  onSelect,
}: {
  disabled: boolean;
  busy: boolean;
  onSelect: (format: DielineDownloadFormat) => void;
}) {
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);
  const id = useId();
  const visible = open && !disabled;
  useEffect(() => {
    if (!visible) {
      return;
    }
    firstOption.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [visible]);

  function choose(format: DielineDownloadFormat) {
    setOpen(false);
    trigger.current?.focus();
    onSelect(format);
  }

  return (
    <div className="dieline-format-picker" ref={picker}>
      <button
        ref={trigger}
        type="button"
        className="customer-button customer-button--primary"
        disabled={disabled}
        aria-busy={busy}
        aria-expanded={visible}
        aria-controls={visible ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {busy ? 'Preparing dieline…' : 'Download dieline'}
      </button>
      {visible && (
        <div id={id} role="group" aria-label="File formats" className="dieline-format-panel">
          <button ref={firstOption} type="button" onClick={() => choose('pdf')}>
            PDF
          </button>
          <button
            type="button"
            onClick={() => choose('ai')}
            aria-describedby={`${id}-compatibility`}
          >
            Illustrator compatible (.ai)
          </button>
          <p id={`${id}-compatibility`}>
            The .ai option contains the same vector PDF for use in Adobe Illustrator.
          </p>
        </div>
      )}
    </div>
  );
}
