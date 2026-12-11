export const MM_PER_INCH = 25.4;

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

export function mmToInches(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inchesToMm(inches: number): number {
  return Math.round((inches * MM_PER_INCH + 1e-9) * 1000) / 1000;
}

export function formatInchFraction(inches: number, denominator = 16): string {
  if (!Number.isFinite(inches)) {
    return '0';
  }

  const sign = inches < 0 ? '-' : '';
  const roundedNumerator = Math.round(Math.abs(inches) * denominator);
  if (roundedNumerator === 0) {
    return '0';
  }

  const whole = Math.floor(roundedNumerator / denominator);
  const remainder = roundedNumerator % denominator;
  if (remainder === 0) {
    return `${sign}${whole}`;
  }

  const divisor = gcd(remainder, denominator);
  const numerator = remainder / divisor;
  const reducedDenominator = denominator / divisor;
  const fraction = `${numerator}/${reducedDenominator}`;

  return whole > 0 ? `${sign}${whole} ${fraction}` : `${sign}${fraction}`;
}

export function formatInchFractionFromMm(mm: number, denominator = 16): string {
  return formatInchFraction(mmToInches(mm), denominator);
}

export function parseInchFractionInput(input: string): number | null {
  const trimmed = input
    .trim()
    .replace(/"/g, '')
    .replace(/in(?:ch(?:es)?)?\.?$/i, '')
    .trim();
  if (trimmed === '') {
    return null;
  }

  const decimal = Number(trimmed);
  if (Number.isFinite(decimal)) {
    return decimal;
  }

  const normalized = trimmed.replace(/-/g, ' ').replace(/\s+/g, ' ');
  const mixedMatch = normalized.match(/^(-?\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const numerator = Number(mixedMatch[2]);
    const denominator = Number(mixedMatch[3]);
    if (denominator === 0) {
      return null;
    }
    const sign = whole < 0 ? -1 : 1;
    return whole + sign * (numerator / denominator);
  }

  const fractionMatch = normalized.match(/^(-?\d+)\/(\d+)$/);
  if (fractionMatch) {
    const numerator = Number(fractionMatch[1]);
    const denominator = Number(fractionMatch[2]);
    if (denominator === 0) {
      return null;
    }
    return numerator / denominator;
  }

  return null;
}
