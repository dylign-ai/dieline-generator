// @vitest-environment jsdom
import { PDFDocument, PrintScaling } from 'pdf-lib';
import { afterEach, expect, it, vi } from 'vitest';
import { createDielineConfig } from './config';
import { createCustomerDielinePdf, getPdfPageSize } from './pdf';

afterEach(() => {
  vi.restoreAllMocks();
  delete (SVGElement.prototype as { getBBox?: () => DOMRect }).getBBox;
});

it('grows the page at full scale and rejects out-of-range PDF pages', () => {
  expect(getPdfPageSize(100, 150)).toEqual({ width: 215.9, height: 279.4 });
  expect(getPdfPageSize(800, 900)).toEqual({ width: 824, height: 946 });
  expect(() => getPdfPageSize(6000, 100)).toThrow('full-size PDF');
});

it.each(['flat-pouch', 'flat-bottom-pouch', 'shopping-bag', 'rollstock'] as const)(
  'exports original-scale base and annotated vector pages for %s',
  async (id) => {
    // jsdom has no canvas text metrics. The browser export uses real font metrics.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (text: string) => ({ width: text.length * 3 }),
    } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    Object.defineProperty(SVGElement.prototype, 'getBBox', {
      configurable: true,
      value(this: SVGElement) {
        return { x: 0, y: 0, width: (this.textContent?.length ?? 0) * 3, height: 5 };
      },
    });
    const blob = await createCustomerDielinePdf(createDielineConfig(id, 'mm'), document);
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error ?? new Error('Could not read the exported PDF.'));
      reader.readAsArrayBuffer(blob);
    });
    const pdf = await PDFDocument.load(bytes);
    expect(blob.type).toBe('application/pdf');
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getSize()).toEqual(pdf.getPage(1).getSize());
    if (id === 'flat-pouch') {
      expect(pdf.getPage(0).getWidth()).toBeCloseTo(612);
    }
    expect(pdf.catalog.getOrCreateViewerPreferences().getPrintScaling()).toBe(PrintScaling.None);
  },
);
