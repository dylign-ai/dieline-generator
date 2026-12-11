export const sealWidthsMm = [5, 6, 7.5] as const;
export type SealWidthMm = (typeof sealWidthsMm)[number];

export function normalizeSealWidthMm(value: number): SealWidthMm {
  return sealWidthsMm.find((width) => width === value) ?? 6;
}
