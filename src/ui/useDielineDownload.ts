import { useRef, useState } from 'react';
import { formatInputDimension, getTemplate, type DielineConfig } from '../core/config';

type DownloadFile = { blob: Blob; name: string };
export type DielineDownloadFormat = 'pdf' | 'ai';
type DownloadRequest = { config: DielineConfig; format: DielineDownloadFormat };

function structureSlug(config: DielineConfig) {
  const options = config.structuralOptions;
  switch (config.templateId) {
    case 'stand-up-pouch-k-seal':
      return {
        kBottom: 'stand-up-pouch-k-seal',
        uBottom: 'stand-up-pouch-doyen',
        plowBottom: 'stand-up-pouch-plow-bottom',
      }[options.sealType];
    case 'flat-bottom-pouch':
      return options.pouchPrinting === 'three_side'
        ? 'flat-bottom-pouch-three-side'
        : 'flat-bottom-pouch-five-side';
    case 'folding-carton-tuck-end':
      if (options.boxStyle === 'auto_lock') {
        return 'folding-carton-auto-bottom';
      }
      return options.boxStyle === 'snap_lock' ? 'folding-carton-snap-lock' : config.templateId;
    case 'stick-pack-top-seal':
      return options.stickPackFormat === 'Roll Film'
        ? 'stick-pack-roll-film'
        : 'stick-pack-' + options.sealedEnd + '-seal';
    case 'rollstock':
      return 'rollstock-' + options.rollstockFormat;
    default:
      return config.templateId;
  }
}

function downloadName(config: DielineConfig, format: DielineDownloadFormat) {
  const template = getTemplate(config.templateId);
  const dimensions = template.axes.map((axis) =>
    formatInputDimension(config.dimensionsMm[axis]!, config.sizeUnit),
  );
  return `Dieline-${structureSlug(config)}-${dimensions.join('x')}${config.sizeUnit === 'inch' ? 'in' : 'mm'}.${format}`;
}

function saveFile({ blob, name }: DownloadFile) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Let the browser consume the object URL before releasing it.
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function useDielineDownload() {
  const pending = useRef(false);
  const snapshot = useRef<DownloadRequest | null>(null);
  const [file, setFile] = useState<DownloadFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download(config: DielineConfig, format: DielineDownloadFormat = 'pdf') {
    if (pending.current) {
      return;
    }
    pending.current = true;
    const input = structuredClone(config);
    snapshot.current = { config: input, format };
    setBusy(true);
    setError(null);
    setFile(null);
    try {
      const { createCustomerDielinePdf } = await import('../core/pdf');
      const next = {
        blob: await createCustomerDielinePdf(input),
        name: downloadName(input, format),
      };
      setFile(next);
      saveFile(next);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'We could not generate your dieline. Please try again.',
      );
    } finally {
      setOpen(true);
      setBusy(false);
      pending.current = false;
    }
  }

  return {
    busy,
    open,
    error,
    hasFile: file !== null,
    download,
    close: () => setOpen(false),
    retry: () => snapshot.current && download(snapshot.current.config, snapshot.current.format),
    downloadAgain: () => {
      if (!file) {
        return;
      }
      try {
        saveFile(file);
        setError(null);
      } catch {
        setError('The download could not start. Please try again.');
      }
    },
  };
}
