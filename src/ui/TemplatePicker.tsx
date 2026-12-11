import { useEffect, useId, useRef, useState } from 'react';
import { getTemplate, templates, type TemplateId } from '../core/config';

const groups = ['Pouches', 'Boxes', 'Bags & Wrap', 'Rollstock'] as const;

export default function TemplatePicker({
  value,
  disabled,
  onSelect,
}: {
  value: TemplateId;
  disabled: boolean;
  onSelect: (id: TemplateId) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const expanded = open && !disabled;

  useEffect(() => {
    if (!expanded) {
      return;
    }
    root.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [expanded]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      className="template-picker"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          close();
          return;
        }
        if (disabled || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          return;
        }
        event.preventDefault();
        if (!expanded) {
          setOpen(true);
          return;
        }
        const options = Array.from(
          root.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
        );
        const current = options.indexOf(document.activeElement as HTMLButtonElement);
        const index =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? options.length - 1
              : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[index]?.focus();
      }}
    >
      <button
        ref={trigger}
        className="customer-field template-picker-trigger"
        type="button"
        role="combobox"
        aria-label="Packaging template"
        aria-haspopup="listbox"
        aria-controls={id}
        aria-describedby={id + '-selected'}
        aria-expanded={expanded}
        disabled={disabled}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="template-picker-icon" aria-hidden="true" />
        <span id={id + '-selected'} className="template-picker-label">
          {getTemplate(value).label}
        </span>
        <span className="editor-chevron" aria-hidden="true" />
      </button>
      {expanded && (
        <div
          className="template-picker-menu"
          id={id}
          role="listbox"
          aria-label="Packaging templates"
        >
          {groups.map((group) => (
            <div className="template-picker-group" key={group} role="group" aria-label={group}>
              <div className="template-picker-group-title" aria-hidden="true">
                {group}
              </div>
              {templates
                .filter((item) => item.group === group)
                .map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    role="option"
                    tabIndex={-1}
                    aria-selected={item.id === value}
                    onClick={() => {
                      close();
                      if (item.id !== value) {
                        onSelect(item.id);
                      }
                    }}
                  >
                    <span className="template-picker-check" aria-hidden="true">
                      {item.id === value ? '✓' : ''}
                    </span>
                    {item.label}
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
