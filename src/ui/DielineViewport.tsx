import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getTemplate, type DielineConfig } from '../core/config';
import { buildCustomerDielineSvg } from '../core/drawing';
import { CUSTOMER_DIELINE_STYLE as colors } from '../utils/customerDielineStyle';

export default function DielineViewport({ config }: { config: DielineConfig }) {
  const drawing = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const paper = getTemplate(config.templateId).axes.includes('length');
  useEffect(() => {
    const svg = buildCustomerDielineSvg(config, document);
    svg.setAttribute('role', 'img');
    const view = drawing.current!;
    const viewport = scroll.current!;
    const [, , width, height] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    const fit = () => {
      if (!viewport.clientWidth || !viewport.clientHeight) {
        return;
      }
      const fitWidth = Math.min(
        viewport.clientWidth - 24,
        ((viewport.clientHeight - 24) * width!) / height!,
      );
      view.style.setProperty('--fit-width', `${Math.max(1, fitWidth)}px`);
    };
    view.replaceChildren(svg);
    const observer = new ResizeObserver(fit);
    observer.observe(viewport);
    fit();
    return () => {
      observer.disconnect();
      svg.remove();
    };
  }, [config]);

  return (
    <>
      <div className="view-header">
        <h2 id="dieline-heading">Dieline</h2>
        <div className="zoom-control" role="group" aria-label="Canvas zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() => setZoom((value) => Math.max(0.75, value - 0.25))}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={() => {
              setZoom(1);
              scroll.current?.scrollTo(0, 0);
            }}
          >
            {Math.round(100 * zoom)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= 3}
            onClick={() => setZoom((value) => Math.min(3, value + 0.25))}
          >
            +
          </button>
        </div>
      </div>
      <div className="dieline-scroll" ref={scroll} tabIndex={0} aria-label="Dieline canvas">
        <div
          className="dieline-drawing"
          ref={drawing}
          style={{ '--zoom': zoom } as CSSProperties}
        />
      </div>
      <ul className="dieline-legend" aria-label="Dieline line guide">
        {[
          [colors.trim, 'Trim line'],
          [colors.crease, paper ? 'Crease line' : 'Seal boundary'],
          [colors.bleed, 'Bleed'],
        ].map(([color, label]) => (
          <li key={label}>
            <span
              aria-hidden="true"
              className={color === colors.crease ? 'dashed' : undefined}
              style={{ color }}
            />
            {label}
          </li>
        ))}
      </ul>
    </>
  );
}
