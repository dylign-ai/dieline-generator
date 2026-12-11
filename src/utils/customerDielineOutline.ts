import type { DielinePanelBounds } from './dielineLayout';

/** Trace the union of the panels, so protruding gussets receive a true 3 mm offset. */
export function customerPanelOutlines(panels: readonly DielinePanelBounds[]): string[] {
  const quantize = (n: number) => Math.round(n * 1e6) / 1e6;
  const xs = [...new Set(panels.flatMap((p) => [quantize(p.x1), quantize(p.x2)]))].sort(
    (a, b) => a - b,
  );
  const ys = [...new Set(panels.flatMap((p) => [quantize(p.y1), quantize(p.y2)]))].sort(
    (a, b) => a - b,
  );
  const cells = new Set<string>();
  for (let x = 0; x < xs.length - 1; x++) {
    for (let y = 0; y < ys.length - 1; y++) {
      const cx = (xs[x]! + xs[x + 1]!) / 2;
      const cy = (ys[y]! + ys[y + 1]!) / 2;
      if (panels.some((p) => cx > p.x1 && cx < p.x2 && cy > p.y1 && cy < p.y2)) {
        cells.add(`${x},${y}`);
      }
    }
  }
  const edges = new Map<string, string>();
  for (const cell of cells) {
    const [x, y] = cell.split(',').map(Number) as [number, number];
    if (!cells.has(`${x},${y - 1}`)) {
      edges.set(`${x},${y}`, `${x + 1},${y}`);
    }
    if (!cells.has(`${x + 1},${y}`)) {
      edges.set(`${x + 1},${y}`, `${x + 1},${y + 1}`);
    }
    if (!cells.has(`${x},${y + 1}`)) {
      edges.set(`${x + 1},${y + 1}`, `${x},${y + 1}`);
    }
    if (!cells.has(`${x - 1},${y}`)) {
      edges.set(`${x},${y + 1}`, `${x},${y}`);
    }
  }
  const paths: string[] = [];
  while (edges.size) {
    const start = edges.keys().next().value!;
    let current = start;
    const points: string[] = [];
    do {
      const [x, y] = current.split(',').map(Number) as [number, number];
      points.push(`${xs[x]},${ys[y]}`);
      const next = edges.get(current);
      if (!next) {
        throw new Error('The dieline outline is not closed.');
      }
      edges.delete(current);
      current = next;
    } while (current !== start);
    paths.push(`M${points.join(' L')} Z`);
  }
  return paths;
}
