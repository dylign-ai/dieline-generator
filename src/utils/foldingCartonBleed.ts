// Remove offset loops at actual line/curve intersections without reshaping the cut.
import type { Point } from './mailerboxToolDielineData';

function formatNumber(value: number): string {
  return Number.isFinite(value) ? String(value) : '0';
}

export function dropSelfIntersectionLoops(path: string): string {
  if (!path) {
    return path;
  }
  type Token = { cmd: string; nums: number[] };
  function tokenise(p: string): Token[] {
    const out: Token[] = [];
    const re = /([MLZAQ])([^MLZAQ]*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(p)) !== null) {
      const cmd = m[1]!;
      const numText = m[2]!.trim();
      const nums =
        numText === ''
          ? []
          : numText
              .split(/[\s,]+/)
              .map(Number)
              .filter(Number.isFinite);
      out.push({ cmd, nums });
    }
    return out;
  }
  function serialise(tokens: Token[]): string {
    return tokens
      .map((t) => (t.nums.length === 0 ? t.cmd : `${t.cmd}${t.nums.map(formatNumber).join(',')}`))
      .join(' ');
  }
  // Convert tokens to a flat list of L segments with their start/end and the
  // index back into the tokens array. M / Z / A / Q are NOT part of the
  // L-only crossing scan; we just remember the running cursor.
  interface Seg {
    tokenIdx: number;
    start: Point;
    end: Point;
  }
  const tokens = tokenise(path);
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const segs: Seg[] = [];
    let cursor: Point = { x: 0, y: 0 };
    for (let i = 0; i < tokens.length; i += 1) {
      const t = tokens[i]!;
      if (t.cmd === 'M') {
        cursor = { x: t.nums[0] ?? cursor.x, y: t.nums[1] ?? cursor.y };
      } else if (t.cmd === 'L') {
        const end = { x: t.nums[0] ?? cursor.x, y: t.nums[1] ?? cursor.y };
        segs.push({ tokenIdx: i, start: cursor, end });
        cursor = end;
      } else if (t.cmd === 'Q') {
        cursor = { x: t.nums[2] ?? cursor.x, y: t.nums[3] ?? cursor.y };
      } else if (t.cmd === 'A') {
        cursor = { x: t.nums[5] ?? cursor.x, y: t.nums[6] ?? cursor.y };
      }
    }
    // Find the first non-adjacent L-L crossing.
    let hit: { i: number; j: number; p: Point } | null = null;
    for (let i = 0; i < segs.length - 2 && !hit; i += 1) {
      const a = segs[i]!;
      const aIsVert = Math.abs(a.start.x - a.end.x) <= 0.05;
      const aIsHoriz = Math.abs(a.start.y - a.end.y) <= 0.05;
      if (!aIsVert && !aIsHoriz) {
        continue;
      }
      for (let j = i + 2; j < segs.length; j += 1) {
        const b = segs[j]!;
        const bIsVert = Math.abs(b.start.x - b.end.x) <= 0.05;
        const bIsHoriz = Math.abs(b.start.y - b.end.y) <= 0.05;
        if (!bIsVert && !bIsHoriz) {
          continue;
        }
        // Only V × H crossings need to be checked (parallel segments don't
        // produce a single intersection point).
        //
        // We accept the intersection if it's STRICTLY INTERIOR to at least
        // one segment and INSIDE-OR-ON-ENDPOINT for the other. That handles
        // the case where one L command happens to end at the crossing x/y
        // (e.g. the FLB bottom-bleed is split into multiple consecutive L
        // commands whose join sits exactly on the vertical that crosses
        // through the FB1 shoulder).
        let p: Point | null = null;
        if (aIsVert && bIsHoriz) {
          const xMin = Math.min(b.start.x, b.end.x);
          const xMax = Math.max(b.start.x, b.end.x);
          const yMin = Math.min(a.start.y, a.end.y);
          const yMax = Math.max(a.start.y, a.end.y);
          const xInside = a.start.x >= xMin - 0.05 && a.start.x <= xMax + 0.05;
          const xInterior = a.start.x > xMin + 0.05 && a.start.x < xMax - 0.05;
          const yInside = b.start.y >= yMin - 0.05 && b.start.y <= yMax + 0.05;
          const yInterior = b.start.y > yMin + 0.05 && b.start.y < yMax - 0.05;
          if (xInside && yInside && (xInterior || yInterior)) {
            p = { x: a.start.x, y: b.start.y };
          }
        } else if (aIsHoriz && bIsVert) {
          const xMin = Math.min(a.start.x, a.end.x);
          const xMax = Math.max(a.start.x, a.end.x);
          const yMin = Math.min(b.start.y, b.end.y);
          const yMax = Math.max(b.start.y, b.end.y);
          const xInside = b.start.x >= xMin - 0.05 && b.start.x <= xMax + 0.05;
          const xInterior = b.start.x > xMin + 0.05 && b.start.x < xMax - 0.05;
          const yInside = a.start.y >= yMin - 0.05 && a.start.y <= yMax + 0.05;
          const yInterior = a.start.y > yMin + 0.05 && a.start.y < yMax - 0.05;
          if (xInside && yInside && (xInterior || yInterior)) {
            p = { x: b.start.x, y: a.start.y };
          }
        }
        if (p) {
          hit = { i, j, p };
          break;
        }
      }
    }
    if (!hit) {
      return serialise(tokens);
    }
    // Rewrite: truncate seg i's endpoint to p (mutate tokens[i].nums to p),
    // then remove tokens between segs[i].tokenIdx + 1 and segs[j].tokenIdx
    // (exclusive on both ends — we keep seg j's token but rewrite its
    // implicit start by also pushing a passthrough L to p before it). The
    // simpler invariant: replace segs[i]'s token with `L p`, drop tokens
    // from segs[i].tokenIdx + 1 up to and INCLUDING anything before
    // segs[j].tokenIdx that's an L (so seg j is still emitted, but starting
    // from p).
    const segI = segs[hit.i]!;
    const segJ = segs[hit.j]!;
    // seg i's token endpoint becomes the intersection.
    tokens[segI.tokenIdx]!.nums = [hit.p.x, hit.p.y];
    // Remove tokens strictly between segI.tokenIdx and segJ.tokenIdx —
    // those are the L commands that form the inner loop.
    const removeCount = segJ.tokenIdx - segI.tokenIdx - 1;
    if (removeCount > 0) {
      tokens.splice(segI.tokenIdx + 1, removeCount);
    }
    // seg j's token now starts implicitly from hit.p and ends at its
    // original endpoint. No modification needed beyond the splice.
  }
  return serialise(tokens);
}

type BleedLoopToken = { cmd: string; nums: number[] };
type BleedLoopArc = {
  center: Point;
  rx: number;
  ry: number;
  rotation: number;
  startAngle: number;
  sweepAngle: number;
};
type BleedLoopSegment = {
  tokenIdx: number;
  token: BleedLoopToken;
  start: Point;
  end: Point;
  arc?: BleedLoopArc | undefined;
};

/** Resolve SVG endpoint arcs, including the radius correction required by SVG. */
function resolveBleedLoopArc(start: Point, token: BleedLoopToken): BleedLoopArc | undefined {
  let [rx, ry] = token.nums.map(Math.abs);
  const [, , degrees, largeArc, sweep, x, y] = token.nums as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (!rx || !ry || Math.hypot(x - start.x, y - start.y) < 1e-9) {
    return undefined;
  }
  const rotation = (degrees * Math.PI) / 180;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const dx = (start.x - x) / 2;
  const dy = (start.y - y) / 2;
  const px = cos * dx + sin * dy;
  const py = -sin * dx + cos * dy;
  const scale = Math.sqrt(Math.max(1, px ** 2 / rx ** 2 + py ** 2 / ry ** 2));
  rx *= scale;
  ry *= scale;
  const factor =
    (largeArc === sweep ? -1 : 1) *
    Math.sqrt(
      Math.max(
        0,
        (rx ** 2 * ry ** 2 - rx ** 2 * py ** 2 - ry ** 2 * px ** 2) /
          (rx ** 2 * py ** 2 + ry ** 2 * px ** 2),
      ),
    );
  const cx = (factor * rx * py) / ry;
  const cy = (-factor * ry * px) / rx;
  const startAngle = Math.atan2((py - cy) / ry, (px - cx) / rx);
  const endAngle = Math.atan2((-py - cy) / ry, (-px - cx) / rx);
  let sweepAngle = endAngle - startAngle;
  if (sweep && sweepAngle < 0) {
    sweepAngle += 2 * Math.PI;
  }
  if (!sweep && sweepAngle > 0) {
    sweepAngle -= 2 * Math.PI;
  }
  return {
    center: {
      x: cos * cx - sin * cy + (start.x + x) / 2,
      y: sin * cx + cos * cy + (start.y + y) / 2,
    },
    rx,
    ry,
    rotation,
    startAngle,
    sweepAngle,
  };
}

function bleedLoopPoint(segment: BleedLoopSegment, t: number): Point {
  const { start, end, arc, token } = segment;
  if (arc) {
    const angle = arc.startAngle + t * arc.sweepAngle;
    const x = arc.rx * Math.cos(angle);
    const y = arc.ry * Math.sin(angle);
    return {
      x: arc.center.x + Math.cos(arc.rotation) * x - Math.sin(arc.rotation) * y,
      y: arc.center.y + Math.sin(arc.rotation) * x + Math.cos(arc.rotation) * y,
    };
  }
  if (token.cmd === 'Q') {
    return {
      x: (1 - t) ** 2 * start.x + 2 * (1 - t) * t * token.nums[0]! + t ** 2 * end.x,
      y: (1 - t) ** 2 * start.y + 2 * (1 - t) * t * token.nums[1]! + t ** 2 * end.y,
    };
  }
  return { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) };
}

function bleedLoopTangent(segment: BleedLoopSegment, t: number): Point {
  const { start, end, arc, token } = segment;
  if (arc) {
    const angle = arc.startAngle + t * arc.sweepAngle;
    const x = -arc.rx * Math.sin(angle) * arc.sweepAngle;
    const y = arc.ry * Math.cos(angle) * arc.sweepAngle;
    return {
      x: Math.cos(arc.rotation) * x - Math.sin(arc.rotation) * y,
      y: Math.sin(arc.rotation) * x + Math.cos(arc.rotation) * y,
    };
  }
  if (token.cmd === 'Q') {
    return {
      x: 2 * ((1 - t) * (token.nums[0]! - start.x) + t * (end.x - token.nums[0]!)),
      y: 2 * ((1 - t) * (token.nums[1]! - start.y) + t * (end.y - token.nums[1]!)),
    };
  }
  return { x: end.x - start.x, y: end.y - start.y };
}

function bleedLoopArcParameter(arc: BleedLoopArc, point: Point): number {
  const dx = point.x - arc.center.x;
  const dy = point.y - arc.center.y;
  const angle = Math.atan2(
    (-Math.sin(arc.rotation) * dx + Math.cos(arc.rotation) * dy) / arc.ry,
    (Math.cos(arc.rotation) * dx + Math.sin(arc.rotation) * dy) / arc.rx,
  );
  const turn = Math.PI * 2;
  const delta = arc.sweepAngle > 0 ? angle - arc.startAngle : arc.startAngle - angle;
  return (((delta % turn) + turn) % turn) / Math.abs(arc.sweepAngle);
}

function bleedLoopIntersections(
  a: BleedLoopSegment,
  b: BleedLoopSegment,
): Array<{ t: number; u: number }> {
  const isLine = (s: BleedLoopSegment) => !s.arc && s.token.cmd !== 'Q';
  const cross = (p: Point, q: Point) => p.x * q.y - p.y * q.x;
  const subtract = (p: Point, q: Point) => ({ x: p.x - q.x, y: p.y - q.y });
  const interior = (t: number) => t > 1e-7 && t < 1 - 1e-7;
  const valid = (hits: Array<{ t: number; u: number }>) =>
    hits.filter(({ t, u }) => interior(t) && interior(u)).sort((x, y) => x.t - y.t);
  const lineHit = (p: Point, q: Point, r: Point, s: Point) => {
    const v = subtract(q, p),
      w = subtract(s, r),
      delta = subtract(r, p);
    const denominator = cross(v, w);
    if (Math.abs(denominator) < 1e-12) {
      const vv = v.x ** 2 + v.y ** 2;
      const ww = w.x ** 2 + w.y ** 2;
      if (vv < 1e-16 || ww < 1e-16 || Math.abs(cross(delta, v)) > 1e-9 * Math.sqrt(vv)) {
        return [];
      }
      const t0 = (delta.x * v.x + delta.y * v.y) / vv;
      const t1 = ((s.x - p.x) * v.x + (s.y - p.y) * v.y) / vv;
      const from = Math.max(0, Math.min(t0, t1));
      const to = Math.min(1, Math.max(t0, t1));
      if (to - from < 1e-9) {
        return [];
      }
      // Offsets on opposite sides of a narrow notch can overlap exactly.
      // An interior point lets loop removal collapse that overlap as well.
      const t = (from + to) / 2;
      const u = ((p.x + t * v.x - r.x) * w.x + (p.y + t * v.y - r.y) * w.y) / ww;
      return [{ t, u }];
    }
    return [{ t: cross(delta, w) / denominator, u: cross(delta, v) / denominator }];
  };
  if (isLine(a) && isLine(b)) {
    return valid(lineHit(a.start, a.end, b.start, b.end));
  }
  if (a.arc && isLine(b)) {
    return bleedLoopIntersections(b, a)
      .map(({ t, u }) => ({ t: u, u: t }))
      .sort((x, y) => x.t - y.t);
  }
  if (isLine(a) && b.arc) {
    const arc = b.arc;
    const local = (p: Point) => ({
      x:
        (Math.cos(arc.rotation) * (p.x - arc.center.x) +
          Math.sin(arc.rotation) * (p.y - arc.center.y)) /
        arc.rx,
      y:
        (-Math.sin(arc.rotation) * (p.x - arc.center.x) +
          Math.cos(arc.rotation) * (p.y - arc.center.y)) /
        arc.ry,
    });
    const start = local(a.start),
      end = local(a.end),
      v = subtract(end, start);
    const qa = v.x ** 2 + v.y ** 2,
      qb = 2 * (start.x * v.x + start.y * v.y),
      qc = start.x ** 2 + start.y ** 2 - 1;
    const discriminant = qb ** 2 - 4 * qa * qc;
    if (qa < 1e-16 || discriminant <= 1e-12) {
      return [];
    }
    return valid(
      [-1, 1].map((sign) => {
        const t = (-qb + sign * Math.sqrt(discriminant)) / (2 * qa);
        return { t, u: bleedLoopArcParameter(arc, bleedLoopPoint(a, t)) };
      }),
    );
  }
  const circular = (arc?: BleedLoopArc) => arc && Math.abs(arc.rx - arc.ry) < 1e-8;
  if (a.arc && b.arc && circular(a.arc) && circular(b.arc)) {
    const delta = subtract(b.arc.center, a.arc.center),
      d = Math.hypot(delta.x, delta.y);
    if (d < 1e-10 || d >= a.arc.rx + b.arc.rx || d <= Math.abs(a.arc.rx - b.arc.rx)) {
      return [];
    }
    const along = (a.arc.rx ** 2 - b.arc.rx ** 2 + d ** 2) / (2 * d);
    const across = Math.sqrt(Math.max(0, a.arc.rx ** 2 - along ** 2));
    return valid(
      [-1, 1].map((sign) => {
        const p = {
          x: a.arc!.center.x + (along * delta.x - sign * across * delta.y) / d,
          y: a.arc!.center.y + (along * delta.y + sign * across * delta.x) / d,
        };
        return { t: bleedLoopArcParameter(a.arc!, p), u: bleedLoopArcParameter(b.arc!, p) };
      }),
    );
  }
  // Ellipse/ellipse and quadratic pairs: find candidate crossings at <0.01 mm
  // chord error, then solve on the original curves. Only true curve hits are used.
  const samples = (s: BleedLoopSegment) => {
    const n = s.arc
      ? Math.max(
          2,
          Math.ceil(
            Math.abs(s.arc.sweepAngle) /
              (2 * Math.acos(Math.max(-1, 1 - 0.01 / Math.max(s.arc.rx, s.arc.ry)))),
          ),
        )
      : s.token.cmd === 'Q'
        ? Math.max(
            2,
            Math.ceil(
              Math.sqrt(
                Math.hypot(
                  s.start.x - 2 * s.token.nums[0]! + s.end.x,
                  s.start.y - 2 * s.token.nums[1]! + s.end.y,
                ) / 0.04,
              ),
            ),
          )
        : 1;
    return Array.from({ length: n + 1 }, (_, i) => bleedLoopPoint(s, i / n));
  };
  const ap = samples(a),
    bp = samples(b),
    hits: Array<{ t: number; u: number }> = [];
  for (let i = 0; i < ap.length - 1; i++) {
    for (let j = 0; j < bp.length - 1; j++) {
      const hit = lineHit(ap[i]!, ap[i + 1]!, bp[j]!, bp[j + 1]!)[0];
      if (!hit || hit.t < 0 || hit.t > 1 || hit.u < 0 || hit.u > 1) {
        continue;
      }
      let t = (i + hit.t) / (ap.length - 1),
        u = (j + hit.u) / (bp.length - 1);
      for (let iteration = 0; iteration < 12; iteration++) {
        const delta = subtract(bleedLoopPoint(b, u), bleedLoopPoint(a, t));
        const da = bleedLoopTangent(a, t),
          db = bleedLoopTangent(b, u),
          determinant = cross(da, db);
        if (Math.abs(determinant) < 1e-12) {
          break;
        }
        t += cross(delta, db) / determinant;
        u += cross(delta, da) / determinant;
        if (Math.hypot(delta.x, delta.y) < 1e-9) {
          break;
        }
      }
      const pa = bleedLoopPoint(a, t),
        pb = bleedLoopPoint(b, u);
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y) < 1e-7) {
        hits.push({ t, u });
      }
    }
  }
  return valid(hits);
}

/** Trim a curve by its original parameter, retaining its center or Bezier shape. */
function trimBleedLoopSegment(segment: BleedLoopSegment, from: number, to: number): BleedLoopToken {
  const end = bleedLoopPoint(segment, to);
  if (segment.arc) {
    const arc = segment.arc;
    return {
      cmd: 'A',
      nums: [
        arc.rx,
        arc.ry,
        segment.token.nums[2]!,
        Math.abs(arc.sweepAngle * (to - from)) > Math.PI ? 1 : 0,
        arc.sweepAngle > 0 ? 1 : 0,
        end.x,
        end.y,
      ],
    };
  }
  if (segment.token.cmd === 'Q') {
    const start = bleedLoopPoint(segment, from),
      tangent = bleedLoopTangent(segment, from);
    return {
      cmd: 'Q',
      nums: [
        start.x + (tangent.x * (to - from)) / 2,
        start.y + (tangent.y * (to - from)) / 2,
        end.x,
        end.y,
      ],
    };
  }
  return { cmd: 'L', nums: [end.x, end.y] };
}

function bleedLoopBounds(segment: BleedLoopSegment) {
  const { arc, start, end, token } = segment;
  if (arc) {
    // The full rotated ellipse encloses any retained portion of its arc.
    const dx = Math.hypot(arc.rx * Math.cos(arc.rotation), arc.ry * Math.sin(arc.rotation));
    const dy = Math.hypot(arc.rx * Math.sin(arc.rotation), arc.ry * Math.cos(arc.rotation));
    return {
      minX: arc.center.x - dx,
      maxX: arc.center.x + dx,
      minY: arc.center.y - dy,
      maxY: arc.center.y + dy,
    };
  }
  // A quadratic lies inside the convex hull of its endpoints and control point.
  const points = [start, end];
  if (token.cmd === 'Q') {
    points.push({ x: token.nums[0]!, y: token.nums[1]! });
  }
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

/** Twice the signed area swept by a line, quadratic or elliptical arc. */
function bleedLoopArea(segment: BleedLoopSegment, from = 0, to = 1) {
  const start = bleedLoopPoint(segment, from);
  const end = bleedLoopPoint(segment, to);
  if (segment.arc) {
    const { center, rx, ry, sweepAngle } = segment.arc;
    return (
      center.x * (end.y - start.y) -
      center.y * (end.x - start.x) +
      rx * ry * sweepAngle * (to - from)
    );
  }
  const integrand = (t: number) => {
    const p = bleedLoopPoint(segment, t);
    const tangent = bleedLoopTangent(segment, t);
    return p.x * tangent.y - p.y * tangent.x;
  };
  // Simpson's rule is exact here: x*y' - y*x' is at most quadratic.
  return ((to - from) * (integrand(from) + 4 * integrand((from + to) / 2) + integrand(to))) / 6;
}

// Remove loops at actual curve intersections. Using an arc's chord as the
// intersection line moves its center when trimmed and can reduce a 3 mm bleed.
export function dropGeneralSelfIntersectionLoops(path: string): string {
  if (!path) {
    return path;
  }
  const tokens: BleedLoopToken[] = Array.from(path.matchAll(/([MLZAQ])([^MLZAQ]*)/g), (match) => ({
    cmd: match[1]!,
    nums:
      match[2]!.trim() === ''
        ? []
        : match[2]!
            .trim()
            .split(/[\s,]+/)
            .map(Number),
  }));
  const serialise = () =>
    tokens
      .map((t) => (t.nums.length ? `${t.cmd}${t.nums.map(formatNumber).join(',')}` : t.cmd))
      .join(' ');
  for (let attempt = 0; attempt < 32; attempt++) {
    const segments: BleedLoopSegment[] = [];
    let cursor = { x: 0, y: 0 };
    for (const [tokenIdx, token] of tokens.entries()) {
      if (token.cmd === 'M') {
        cursor = { x: token.nums[0]!, y: token.nums[1]! };
      } else if (['L', 'A', 'Q'].includes(token.cmd)) {
        const end = { x: token.nums.at(-2)!, y: token.nums.at(-1)! };
        segments.push({
          tokenIdx,
          token,
          start: cursor,
          end,
          ...(token.cmd === 'A' ? { arc: resolveBleedLoopArc(cursor, token) } : {}),
        });
        cursor = end;
      }
    }
    const bounds = segments.map(bleedLoopBounds);
    const isClosed = tokens.at(-1)?.cmd === 'Z' && tokens.filter((t) => t.cmd === 'M').length === 1;
    const areaPrefix = [0];
    for (const segment of segments) {
      areaPrefix.push(areaPrefix.at(-1)! + bleedLoopArea(segment));
    }
    const first = segments[0]?.start;
    const last = segments.at(-1)?.end;
    const totalArea =
      areaPrefix.at(-1)! + (first && last ? last.x * first.y - last.y * first.x : 0);
    let clipped = false;
    for (let i = 0; i < segments.length - 2 && !clipped; i++) {
      for (let j = i + 2; j < segments.length; j++) {
        const left = bounds[i]!,
          right = bounds[j]!;
        if (
          left.maxX < right.minX ||
          right.maxX < left.minX ||
          left.maxY < right.minY ||
          right.maxY < left.minY
        ) {
          continue;
        }
        const a = segments[i]!,
          b = segments[j]!;
        const hit = bleedLoopIntersections(a, b)[0];
        if (!hit) {
          continue;
        }
        const innerArea =
          bleedLoopArea(a, hit.t, 1) +
          areaPrefix[j]! -
          areaPrefix[i + 1]! +
          bleedLoopArea(b, 0, hit.u);
        if (isClosed && Math.abs(innerArea) > Math.abs(totalArea - innerArea) + 1e-8) {
          // A small loop may straddle M/Z. Keep the main contour between
          // the crossing curves instead of deleting almost the entire net.
          const point = bleedLoopPoint(a, hit.t);
          const retained = [
            { cmd: 'M', nums: [point.x, point.y] },
            trimBleedLoopSegment(a, hit.t, 1),
            ...tokens.slice(a.tokenIdx + 1, b.tokenIdx),
            trimBleedLoopSegment(b, 0, hit.u),
            { cmd: 'Z', nums: [] },
          ];
          tokens.splice(0, tokens.length, ...retained);
          clipped = true;
          break;
        }
        tokens[a.tokenIdx] = trimBleedLoopSegment(a, 0, hit.t);
        tokens[b.tokenIdx] = trimBleedLoopSegment(b, hit.u, 1);
        tokens.splice(a.tokenIdx + 1, b.tokenIdx - a.tokenIdx - 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) {
      break;
    }
  }
  return serialise();
}
