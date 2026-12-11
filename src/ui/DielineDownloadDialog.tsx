import { useEffect, useRef } from 'react';

type Props = {
  open: boolean;
  error: string | null;
  hasFile: boolean;
  busy: boolean;
  onClose: () => void;
  onRetry: () => void;
  onDownload: () => void;
};

export default function DielineDownloadDialog({
  open,
  error,
  hasFile,
  busy,
  onClose,
  onRetry,
  onDownload,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) {
      ref.current?.showModal();
    }
    if (!open && ref.current?.open) {
      ref.current.close();
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="customer-dialog"
      aria-labelledby="dieline-download-title"
      aria-describedby="dieline-download-description"
    >
      <h2 id="dieline-download-title">
        {error ? 'Your download needs attention' : 'Your dieline is downloading'}
      </h2>
      <p id="dieline-download-description" className={error ? 'field-error' : undefined}>
        {error ?? 'Your download should start automatically. If it doesn’t, click Download again.'}
      </p>
      {error && !hasFile && (
        <p>Try again uses the configuration you submitted for this download.</p>
      )}
      <div className="download-actions">
        <button
          type="button"
          className="customer-button customer-button--secondary"
          onClick={onClose}
        >
          Done
        </button>
        <button
          type="button"
          className="customer-button customer-button--primary"
          disabled={busy}
          onClick={hasFile ? onDownload : onRetry}
        >
          {hasFile ? 'Download again' : 'Try again'}
        </button>
      </div>
    </dialog>
  );
}
