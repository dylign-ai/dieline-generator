const MAX_EXPANDED_LENGTH_MM = 1500;
const MAX_EXPANDED_WIDTH_MM = 1000;

function roundLimit(value: number) {
  // Keep the exact boundary until the input rounds down in its display unit.
  return Math.max(1, value);
}

export function getShoppingBagSheetDimensionLimits({
  lengthMm,
  widthMm,
  heightMm,
}: {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}) {
  return {
    width: { minMm: 100, maxMm: roundLimit((MAX_EXPANDED_LENGTH_MM - 20 - widthMm * 2) / 2) },
    gusset: {
      minMm: 40,
      maxMm: roundLimit(
        Math.min(
          (MAX_EXPANDED_LENGTH_MM - 20 - lengthMm * 2) / 2,
          (MAX_EXPANDED_WIDTH_MM - 40 - heightMm) / 0.75,
        ),
      ),
    },
    height: { minMm: 120, maxMm: roundLimit(MAX_EXPANDED_WIDTH_MM - 40 - widthMm * 0.75) },
  };
}

export function getFoldingCartonSheetDimensionLimits({
  lengthMm,
  widthMm,
  heightMm,
}: {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}) {
  return {
    width: { minMm: 30, maxMm: roundLimit((MAX_EXPANDED_LENGTH_MM - 20 - widthMm * 2) / 2) },
    height: {
      minMm: 30,
      maxMm: roundLimit(
        Math.min(
          (MAX_EXPANDED_LENGTH_MM - 20 - lengthMm * 2) / 2,
          (MAX_EXPANDED_WIDTH_MM - 10 - heightMm) / 2,
        ),
      ),
    },
    gusset: { minMm: 50, maxMm: roundLimit(MAX_EXPANDED_WIDTH_MM - 10 - widthMm * 2) },
  };
}

export function getMailerBoxSheetDimensionLimits({
  lengthMm,
  widthMm,
  heightMm,
}: {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}) {
  return {
    width: { minMm: 80, maxMm: roundLimit(1480 - heightMm * 4) },
    height: { minMm: 80, maxMm: roundLimit((MAX_EXPANDED_WIDTH_MM - heightMm * 3) / 2) },
    gusset: {
      minMm: 30,
      maxMm: roundLimit(Math.min((1480 - lengthMm) / 4, (MAX_EXPANDED_WIDTH_MM - widthMm * 2) / 3)),
    },
  };
}
