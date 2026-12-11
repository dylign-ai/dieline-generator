// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { createDielineConfig } from '../core/config';
import { createCustomerDielinePdf } from '../core/pdf';
import { useDielineDownload } from './useDielineDownload';

vi.mock('../core/pdf', () => ({ createCustomerDielinePdf: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('coalesces concurrent clicks and retries the original configuration', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let rejectFirst!: (reason: Error) => void;
  vi.mocked(createCustomerDielinePdf)
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectFirst = reject;
        }),
    )
    .mockResolvedValueOnce(new Blob(['pdf']));
  let filename: string | undefined;
  const linkClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    filename = this.download;
  });
  const objectUrl = vi.fn(() => 'blob:test');
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = objectUrl;
      static revokeObjectURL = vi.fn();
    },
  );
  const config = createDielineConfig('flat-pouch');
  const root = createRoot(document.createElement('div'));
  let flow!: ReturnType<typeof useDielineDownload>;
  function Harness() {
    flow = useDielineDownload();
    return null;
  }
  try {
    await act(async () => root.render(<Harness />));
    let first: Promise<void> | undefined;
    await act(async () => {
      first = flow.download(config, 'ai');
      await flow.download(config);
    });
    expect(createCustomerDielinePdf).toHaveBeenCalledTimes(1);
    config.dimensionsMm.width = 100;
    await act(async () => {
      rejectFirst(new Error('Generation failed'));
      await first;
    });
    expect(flow.error).toBe('Generation failed');
    await act(async () => flow.retry());
    expect(vi.mocked(createCustomerDielinePdf).mock.calls[1]?.[0].dimensionsMm.width).toBe(76.2);
    expect(linkClick).toHaveBeenCalledTimes(1);
    expect(filename).toBe('Dieline-flat-pouch-3x4in.ai');
    expect(objectUrl).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
  }
});
