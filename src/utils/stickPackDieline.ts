import { DIELINE_PADDING } from '../constants/uiConstants';

interface StickPackLayoutInput {
  width: number;
  height: number;
  sealWidthMm: number;
}

export function getStickPackPanels({ width, height, sealWidthMm }: StickPackLayoutInput) {
  const sideWidth = width / 2;
  const panels = [
    {
      id: 'leftGusset' as const,
      label: 'BACK SEAL',
      backgroundPanel: 'leftGusset' as const,
      x: DIELINE_PADDING,
      y: DIELINE_PADDING,
      width: sealWidthMm,
      height,
    },
    {
      id: 'gusset' as const,
      label: 'BACK - RIGHT SIDE',
      backgroundPanel: 'gusset' as const,
      x: DIELINE_PADDING + sealWidthMm,
      y: DIELINE_PADDING,
      width: sideWidth,
      height,
    },
    {
      id: 'front' as const,
      label: 'FRONT',
      backgroundPanel: 'front' as const,
      x: DIELINE_PADDING + sealWidthMm + sideWidth,
      y: DIELINE_PADDING,
      width,
      height,
    },
    {
      id: 'rightGusset' as const,
      label: 'BACK - LEFT SIDE',
      backgroundPanel: 'rightGusset' as const,
      x: DIELINE_PADDING + sealWidthMm + sideWidth + width,
      y: DIELINE_PADDING,
      width: sideWidth,
      height,
    },
    {
      id: 'back' as const,
      label: 'BACK SEAL',
      backgroundPanel: 'back' as const,
      x: DIELINE_PADDING + sealWidthMm + sideWidth + width + sideWidth,
      y: DIELINE_PADDING,
      width: sealWidthMm,
      height,
    },
  ];

  return panels.map((panel) => ({
    ...panel,
    x1: panel.x,
    y1: panel.y,
    x2: panel.x + panel.width,
    y2: panel.y + panel.height,
    cx: panel.x + panel.width / 2,
    cy: panel.y + panel.height / 2,
  }));
}
