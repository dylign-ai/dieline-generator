import { lazy, Suspense, useState } from 'react';
import {
  createDielineConfig,
  getTemplate,
  validateDielineConfig,
  type DielineConfig,
  type TemplateId,
} from '../core/config';
import type { PreviewMode } from '../preview/models';
import SetupPanel from './SetupPanel';
import TemplatePicker from './TemplatePicker';
import MobileWorkspaceTabs from './MobileWorkspaceTabs';
import DielineViewport from './DielineViewport';
import DielineDownloadDialog from './DielineDownloadDialog';
import DielineFormatPicker from './DielineFormatPicker';
import { useDielineDownload } from './useDielineDownload';

const ModelViewport = lazy(() => import('../preview/ModelViewport'));
const mobileViews = [
  { id: 'dieline', label: 'Dieline' },
  { id: 'preview', label: '3D preview' },
] as const;

export default function App() {
  const [session, setSession] = useState(() => {
    const config = createDielineConfig('stand-up-pouch-k-seal');
    return { config, preview: config, error: null as ReturnType<typeof validateDielineConfig> };
  });
  const [view, setView] = useState<(typeof mobileViews)[number]['id']>('dieline');
  const [setupOpen, setSetupOpen] = useState(false);
  const [mode, setMode] = useState<PreviewMode>('formed');
  const download = useDielineDownload();
  const { config, preview, error } = session;
  const template = getTemplate(preview.templateId);
  const paper = template.axes.includes('length');
  const viewOptions: ReadonlyArray<{ id: PreviewMode; label: string }> =
    template.productType === 'Shopping Bag'
      ? []
      : paper
        ? [
            { id: 'formed', label: 'Closed' },
            { id: 'open', label: 'Opened' },
          ]
        : template.productType === 'Flat Bottom Pouch'
          ? [
              { id: 'flat', label: 'Flat' },
              { id: 'formed', label: 'Inflated' },
              { id: 'open', label: 'Opened' },
            ]
          : [
              { id: 'formed', label: 'Filled' },
              { id: 'flat', label: 'Flat' },
            ];

  function update(input: DielineConfig) {
    const validation = validateDielineConfig(input);
    setSession((last) => ({
      config: input,
      preview: validation ? last.preview : input,
      error: validation,
    }));
  }

  function selectTemplate(id: TemplateId) {
    setMode('formed');
    update(createDielineConfig(id, config.sizeUnit));
  }

  return (
    <main className="simple-dieline-editor">
      <header className="dieline-editor-header">
        <div className="dieline-editor-product">
          <TemplatePicker
            value={config.templateId}
            disabled={download.busy}
            onSelect={selectTemplate}
          />
          <h1>Dylign Dieline Generator</h1>
        </div>
        <DielineFormatPicker
          disabled={download.busy || error !== null}
          busy={download.busy}
          onSelect={(format) => void download.download(config, format)}
        />
      </header>
      <div className="dieline-editor-body" data-mobile-view={view} data-mobile-setup={setupOpen}>
        <div className="dieline-editor-mobile-tools">
          <button
            type="button"
            className="editor-choice"
            aria-expanded={setupOpen}
            aria-controls="packaging-setup"
            onClick={() => setSetupOpen((open) => !open)}
          >
            Setup
          </button>
          <MobileWorkspaceTabs
            items={mobileViews}
            activeView={view}
            onChange={(next) => {
              setView(next);
              setSetupOpen(false);
            }}
          />
        </div>
        <SetupPanel
          key={config.templateId}
          config={config}
          error={error}
          onChange={update}
          disabled={download.busy}
        />
        <section
          id="view-dieline"
          className="dieline-editor-canvas"
          aria-labelledby="dieline-heading"
        >
          <DielineViewport key={preview.templateId} config={preview} />
        </section>
        <section
          id="view-preview"
          className="dieline-editor-preview"
          aria-labelledby="preview-heading"
        >
          <div className="view-header">
            <h2 id="preview-heading">3D preview</h2>
          </div>
          <Suspense
            fallback={
              <p role="status" className="preview-loading">
                Loading 3D preview…
              </p>
            }
          >
            <ModelViewport config={preview} mode={mode} />
          </Suspense>
          {viewOptions.length > 0 && (
            <div
              className="segmented-control preview-modes"
              role="group"
              aria-label="3D model view"
            >
              {viewOptions.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  onClick={() => setMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      <DielineDownloadDialog
        open={download.open}
        error={download.error}
        hasFile={download.hasFile}
        busy={download.busy}
        onClose={download.close}
        onRetry={() => void download.retry()}
        onDownload={download.downloadAgain}
      />
    </main>
  );
}
