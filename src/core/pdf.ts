import { jsPDF } from 'jspdf';
import { PDFDocument, PDFName, PDFString, PrintScaling } from 'pdf-lib';
import { svg2pdf } from 'svg2pdf.js';
import { getTemplate, type DielineConfig } from './config';
import { buildCustomerDielineSvg, formatDimension } from './drawing';
import { CUSTOMER_DIELINE_STYLE as colors } from '../utils/customerDielineStyle';

const maxPageMm = (14_400 * 25.4) / 72;
const inset = 12;
const drawingTop = 32;

export function getPdfPageSize(drawingWidth: number, drawingHeight: number) {
  const width = Math.max(215.9, drawingWidth + 2 * inset);
  const height = Math.max(279.4, drawingHeight + drawingTop + 14);
  if (!Number.isFinite(width) || !Number.isFinite(height) || Math.max(width, height) > maxPageMm) {
    throw new Error('This dieline exceeds the supported full-size PDF page dimensions.');
  }
  return { width, height };
}

async function setPrintPreferences(source: ArrayBuffer) {
  const pdf = await PDFDocument.load(source);
  const preferences = pdf.catalog.getOrCreateViewerPreferences();
  preferences.setPrintScaling(PrintScaling.None);
  preferences.setPickTrayByPDFSize(true);
  const { context } = pdf;
  const layer = context.register(
    context.obj({
      Type: 'OCG',
      Name: PDFString.of('Design'),
      Intent: ['View', 'Design'],
      Usage: { View: { ViewState: 'ON' }, Print: { PrintState: 'ON' } },
    }),
  );
  pdf.catalog.set(
    PDFName.of('OCProperties'),
    context.obj({
      OCGs: [layer],
      D: { Name: PDFString.of('Design'), BaseState: 'ON', ON: [layer], Order: [layer] },
    }),
  );
  for (const page of pdf.getPages()) {
    page.node.normalize();
    const resources = page.node.Resources();
    if (!resources) {
      throw new Error('The dieline PDF is missing its drawing resources.');
    }
    resources.set(PDFName.of('Properties'), context.obj({ Design: layer }));
    const start = context.register(context.flateStream('/OC /Design BDC\n'));
    const end = context.register(context.flateStream('\nEMC\n'));
    if (!page.node.wrapContentStreams(start, end)) {
      throw new Error('The dieline PDF is missing its drawing content.');
    }
  }
  return pdf.save();
}

function drawPageInformation(
  pdf: jsPDF,
  config: DielineConfig,
  annotations: boolean,
  pageHeight: number,
) {
  const template = getTemplate(config.templateId);
  pdf.setFont('helvetica', 'bold').setFontSize(13);
  pdf.text(`${template.label} dieline`, inset, 13);
  pdf.setFont('helvetica', 'normal').setFontSize(8);
  const dimensions = template.axes.map(
    (axis) =>
      `${axis[0]!.toUpperCase()} ${formatDimension(config.dimensionsMm[axis]!, config.sizeUnit)}`,
  );
  pdf.text(
    `${dimensions.join('  /  ')}    ${annotations ? 'Annotated template' : 'Base template'}`,
    inset,
    19,
  );
  const paper = template.axes.includes('length');
  let x = inset;
  for (const [color, label] of [
    [colors.trim, 'Trim line'],
    [colors.crease, paper ? 'Crease line' : 'Seal boundary'],
    [colors.bleed, '3 mm bleed'],
  ] as const) {
    pdf
      .setDrawColor(color)
      .setLineWidth(0.5)
      .line(x, 25, x + 6, 25);
    pdf.text(label, x + 8, 26);
    x += pdf.getTextWidth(label) + 14;
  }
  pdf.text(
    'Print at actual size (100%). Confirm the dieline with your packaging supplier.',
    inset,
    pageHeight - 7,
  );
}

export async function createCustomerDielinePdf(
  config: DielineConfig,
  doc: Document = document,
): Promise<Blob> {
  const base = buildCustomerDielineSvg(config, doc, { annotations: false });
  const annotated = buildCustomerDielineSvg(config, doc);
  const [, , drawingWidth, drawingHeight] = base.getAttribute('viewBox')!.split(' ').map(Number);
  const { width, height } = getPdfPageSize(drawingWidth!, drawingHeight!);
  const orientation = width > height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    unit: 'mm',
    format: [width, height],
    orientation,
    compress: true,
    floatPrecision: 8,
  });
  pdf.setDisplayMode('original');
  pdf.setProperties({
    title: `${getTemplate(config.templateId).label} dieline`,
    creator: 'Dylign Dieline Generator',
  });

  for (const [svg, annotations] of [
    [base, false],
    [annotated, true],
  ] as const) {
    if (annotations) {
      pdf.addPage([width, height], orientation);
    }
    drawPageInformation(pdf, config, annotations, height);
    const host = doc.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none';
    host.append(svg);
    doc.body.append(host);
    try {
      // The SVG and PDF both use millimetres. Placement only translates the drawing.
      await svg2pdf(svg, pdf, {
        x: (width - drawingWidth!) / 2,
        y: drawingTop,
        width: drawingWidth,
        height: drawingHeight,
      });
    } finally {
      host.remove();
    }
  }

  const bytes = await setPrintPreferences(pdf.output('arraybuffer'));
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}
