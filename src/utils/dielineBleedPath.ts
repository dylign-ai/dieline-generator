// Shared dieline bleed offset pipeline (extracted from mailer box tooling).
import type { Point } from './mailerboxToolDielineData';

export const DIELINE_BLEED_MITER_LIMIT = 4;

type PathCommand = 'M' | 'L' | 'Q' | 'A' | 'Z';

type ParsedSegment =
  | { command: 'M' | 'L'; values: [number, number] }
  | { command: 'Q'; values: [number, number, number, number] }
  | { command: 'A'; values: [number, number, number, number, number, number, number] }
  | { command: 'Z'; values: [] };

function round(value: number): number {
  return Number(value.toFixed(4));
}

function tokenizePath(path: string): string[] {
  return path.match(/[MLQAZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
}

function dedupeSequentialPoints(points: readonly Point[], epsilon = 0.01): Point[] {
  const deduped: Point[] = [];
  for (const point of points) {
    const previous = deduped[deduped.length - 1];
    if (
      previous &&
      Math.abs(previous.x - point.x) <= epsilon &&
      Math.abs(previous.y - point.y) <= epsilon
    ) {
      continue;
    }
    deduped.push(point);
  }
  if (deduped.length > 1) {
    const first = deduped[0]!;
    const last = deduped[deduped.length - 1]!;
    if (Math.abs(first.x - last.x) <= epsilon && Math.abs(first.y - last.y) <= epsilon) {
      deduped.pop();
    }
  }
  return deduped;
}

const MAILER_BLEED_REFERENCE_SMALL_RADII: readonly number[] = [];

function parsePath(path: string): ParsedSegment[] {
  const tokens = tokenizePath(path);
  const segments: ParsedSegment[] = [];
  let index = 0;
  while (index < tokens.length) {
    const command = tokens[index++] as PathCommand;
    switch (command) {
      case 'M':
      case 'L':
        segments.push({
          command,
          values: [Number(tokens[index++]), Number(tokens[index++])],
        });
        break;
      case 'Q':
        segments.push({
          command,
          values: [
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
          ],
        });
        break;
      case 'A':
        segments.push({
          command,
          values: [
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
            Number(tokens[index++]),
          ],
        });
        break;
      case 'Z':
        segments.push({ command, values: [] });
        break;
      default:
        throw new Error(`Unsupported path command: ${command as string}`);
    }
  }
  return segments;
}

function serializePath(segments: readonly ParsedSegment[]): string {
  return segments
    .map((segment) => {
      switch (segment.command) {
        case 'M':
        case 'L':
          return `${segment.command}${round(segment.values[0])},${round(segment.values[1])}`;
        case 'Q':
          return `Q${round(segment.values[0])},${round(segment.values[1])} ${round(segment.values[2])},${round(segment.values[3])}`;
        case 'A':
          return `A${round(segment.values[0])},${round(segment.values[1])} ${round(segment.values[2])} ${segment.values[3]},${segment.values[4]} ${round(segment.values[5])},${round(segment.values[6])}`;
        case 'Z':
          return 'Z';
      }
    })
    .join(' ');
}

type MutablePathSegment = {
  command: 'L' | 'Q' | 'A';
  start: Point;
  end: Point;
  control?: Point | undefined;
  rx?: number | undefined;
  ry?: number | undefined;
  angle?: number | undefined;
  largeArc?: number | undefined;
  sweep?: number | undefined;
  suppress?: boolean;
};

function pathToMutableSegments(path: string): MutablePathSegment[] {
  const parsed = parsePath(path);
  const segments: MutablePathSegment[] = [];
  let current: Point | null = null;
  let subpathStart: Point | null = null;

  for (const segment of parsed) {
    switch (segment.command) {
      case 'M':
        current = { x: segment.values[0], y: segment.values[1] };
        subpathStart = current;
        break;
      case 'L': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[0], y: segment.values[1] };
        segments.push({ command: 'L', start: current, end });
        current = end;
        break;
      }
      case 'Q': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[2], y: segment.values[3] };
        segments.push({
          command: 'Q',
          start: current,
          control: { x: segment.values[0], y: segment.values[1] },
          end,
        });
        current = end;
        break;
      }
      case 'A': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[5], y: segment.values[6] };
        segments.push({
          command: 'A',
          start: current,
          end,
          rx: segment.values[0],
          ry: segment.values[1],
          angle: segment.values[2],
          largeArc: segment.values[3],
          sweep: segment.values[4],
        });
        current = end;
        break;
      }
      case 'Z':
        if (current && subpathStart && !pointsAlmostEqual(current, subpathStart, 0.001)) {
          segments.push({ command: 'L', start: current, end: subpathStart });
          current = subpathStart;
        }
        break;
    }
  }

  return segments;
}

function mutableSegmentsToPath(segments: readonly MutablePathSegment[]): string {
  const active = segments.filter((segment) => !segment.suppress);
  if (active.length === 0) {
    return '';
  }

  const parsed: ParsedSegment[] = [
    { command: 'M', values: [active[0]!.start.x, active[0]!.start.y] },
  ];
  for (const segment of active) {
    switch (segment.command) {
      case 'L':
        parsed.push({ command: 'L', values: [segment.end.x, segment.end.y] });
        break;
      case 'Q':
        parsed.push({
          command: 'Q',
          values: [segment.control!.x, segment.control!.y, segment.end.x, segment.end.y],
        });
        break;
      case 'A':
        parsed.push({
          command: 'A',
          values: [
            segment.rx!,
            segment.ry!,
            segment.angle!,
            segment.largeArc!,
            segment.sweep!,
            segment.end.x,
            segment.end.y,
          ],
        });
        break;
    }
  }
  parsed.push({ command: 'Z', values: [] });
  return serializePath(parsed);
}

const PATH_HIT_EPSILON = 0.75;

const QUADRATIC_SUBDIVISIONS = 12;

function quadraticPoint(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function vectorAngle(ux: number, uy: number, vx: number, vy: number) {
  const dot = ux * vx + uy * vy;
  const det = ux * vy - uy * vx;
  return Math.atan2(det, dot);
}

function arcToPolyline(start: Point, segment: Extract<ParsedSegment, { command: 'A' }>): Point[] {
  const geometry = resolveArcGeometry(start, segment);
  if (!geometry) {
    return [{ x: segment.values[5], y: segment.values[6] }];
  }

  const subdivisions = Math.max(
    8,
    Math.ceil(
      ((Math.abs(geometry.deltaAngle) / (Math.PI / 8)) * Math.max(geometry.rx, geometry.ry)) / 12,
    ),
  );
  const points: Point[] = [];
  const angle = (geometry.angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);

  for (let step = 1; step <= subdivisions; step += 1) {
    const theta = geometry.startAngle + (geometry.deltaAngle * step) / subdivisions;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    points.push({
      x: geometry.center.x + geometry.rx * cosPhi * cosTheta - geometry.ry * sinPhi * sinTheta,
      y: geometry.center.y + geometry.rx * sinPhi * cosTheta + geometry.ry * cosPhi * sinTheta,
    });
  }

  points[points.length - 1] = geometry.end;
  return points;
}

function pointsAlmostEqual(a: Point, b: Point, epsilon = PATH_HIT_EPSILON / 2) {
  return Math.abs(a.x - b.x) <= epsilon && Math.abs(a.y - b.y) <= epsilon;
}

function pathToOutline(path: string): Point[] {
  const segments = parsePath(path);
  const outline: Point[] = [];
  let current: Point | null = null;
  let subpathStart: Point | null = null;

  for (const segment of segments) {
    switch (segment.command) {
      case 'M': {
        current = { x: segment.values[0], y: segment.values[1] };
        subpathStart = current;
        if (outline.length === 0 || !pointsAlmostEqual(outline[outline.length - 1]!, current)) {
          outline.push(current);
        }
        break;
      }
      case 'L': {
        current = { x: segment.values[0], y: segment.values[1] };
        outline.push(current);
        break;
      }
      case 'Q': {
        if (!current) {
          break;
        }
        const control = { x: segment.values[0], y: segment.values[1] };
        const end = { x: segment.values[2], y: segment.values[3] };
        for (let step = 1; step <= QUADRATIC_SUBDIVISIONS; step += 1) {
          outline.push(quadraticPoint(current, control, end, step / QUADRATIC_SUBDIVISIONS));
        }
        current = end;
        break;
      }
      case 'A': {
        if (!current) {
          break;
        }
        const points = arcToPolyline(current, segment);
        outline.push(...points);
        current = points[points.length - 1] ?? current;
        break;
      }
      case 'Z': {
        if (
          subpathStart &&
          outline.length > 0 &&
          !pointsAlmostEqual(outline[outline.length - 1]!, subpathStart)
        ) {
          outline.push(subpathStart);
        }
        current = subpathStart;
        break;
      }
    }
  }

  return outline;
}

function signedPolygonArea(points: readonly Point[]): number {
  if (points.length < 3) {
    return 0;
  }
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const next = points[(index + 1) % points.length]!;
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}

function normalizeVector(x: number, y: number): Point {
  const length = Math.hypot(x, y);
  if (length <= Number.EPSILON) {
    return { x: 0, y: 0 };
  }
  return { x: x / length, y: y / length };
}

function lineIntersection(
  pointA: Point,
  directionA: Point,
  pointB: Point,
  directionB: Point,
): Point | null {
  const denominator = directionA.x * directionB.y - directionA.y * directionB.x;
  if (Math.abs(denominator) <= 1e-6) {
    return null;
  }

  const delta = { x: pointB.x - pointA.x, y: pointB.y - pointA.y };
  const t = (delta.x * directionB.y - delta.y * directionB.x) / denominator;

  return {
    x: pointA.x + directionA.x * t,
    y: pointA.y + directionA.y * t,
  };
}

function pointDistance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

type ResolvedArcGeometry = {
  rx: number;
  ry: number;
  center: Point;
  startAngle: number;
  deltaAngle: number;
  angleDeg: number;
  largeArcFlag: number;
  sweepFlag: number;
  end: Point;
};

function resolveArcGeometry(
  start: Point,
  segment: Extract<ParsedSegment, { command: 'A' }>,
): ResolvedArcGeometry | null {
  // eslint-disable-next-line prefer-const -- Keep one tuple destructuring pass while updating its radii.
  let [rx, ry, angleDeg, largeArcFlag, sweepFlag, x, y] = segment.values;
  const end = { x, y };

  if (
    (Math.abs(start.x - end.x) <= Number.EPSILON && Math.abs(start.y - end.y) <= Number.EPSILON) ||
    rx === 0 ||
    ry === 0
  ) {
    return null;
  }

  rx = Math.abs(rx);
  ry = Math.abs(ry);

  const angle = (angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);

  const dx = (start.x - end.x) / 2;
  const dy = (start.y - end.y) / 2;
  const x1Prime = cosPhi * dx + sinPhi * dy;
  const y1Prime = -sinPhi * dx + cosPhi * dy;

  const radiiCheck = (x1Prime * x1Prime) / (rx * rx) + (y1Prime * y1Prime) / (ry * ry);
  if (radiiCheck > 1) {
    const scale = Math.sqrt(radiiCheck);
    rx *= scale;
    ry *= scale;
  }

  const sign = largeArcFlag === sweepFlag ? -1 : 1;
  const numerator = rx * rx * ry * ry - rx * rx * y1Prime * y1Prime - ry * ry * x1Prime * x1Prime;
  const denominator = rx * rx * y1Prime * y1Prime + ry * ry * x1Prime * x1Prime;
  const factor = denominator === 0 ? 0 : sign * Math.sqrt(Math.max(0, numerator / denominator));

  const cxPrime = (factor * rx * y1Prime) / ry;
  const cyPrime = (-factor * ry * x1Prime) / rx;

  const center = {
    x: cosPhi * cxPrime - sinPhi * cyPrime + (start.x + end.x) / 2,
    y: sinPhi * cxPrime + cosPhi * cyPrime + (start.y + end.y) / 2,
  };

  const startVector = {
    x: (x1Prime - cxPrime) / rx,
    y: (y1Prime - cyPrime) / ry,
  };
  const endVector = {
    x: (-x1Prime - cxPrime) / rx,
    y: (-y1Prime - cyPrime) / ry,
  };

  const startAngle = vectorAngle(1, 0, startVector.x, startVector.y);
  let deltaAngle = vectorAngle(startVector.x, startVector.y, endVector.x, endVector.y);

  if (!sweepFlag && deltaAngle > 0) {
    deltaAngle -= Math.PI * 2;
  }
  if (sweepFlag && deltaAngle < 0) {
    deltaAngle += Math.PI * 2;
  }

  return {
    rx,
    ry,
    center,
    startAngle,
    deltaAngle,
    angleDeg,
    largeArcFlag,
    sweepFlag,
    end,
  };
}

/** Keep browser/PDF arc-to-cubic rendering error below manufacturing tolerances. */
export function splitDielineArcsForRendering(path: string): string {
  if (!path.includes('A')) {
    return path;
  }
  const result: ParsedSegment[] = [];
  let current: Point = { x: 0, y: 0 };
  let subpathStart = current;
  for (const segment of parsePath(path)) {
    if (segment.command === 'A') {
      const geometry = resolveArcGeometry(current, segment);
      if (geometry) {
        const count = Math.max(1, Math.ceil(Math.abs(geometry.deltaAngle) / (Math.PI / 8)));
        for (let i = 1; i <= count; i += 1) {
          const end =
            i === count
              ? geometry.end
              : ellipsePointAtAngle(
                  geometry,
                  geometry.startAngle + (geometry.deltaAngle * i) / count,
                );
          result.push({
            command: 'A',
            values: [
              geometry.rx,
              geometry.ry,
              geometry.angleDeg,
              0,
              geometry.sweepFlag,
              end.x,
              end.y,
            ],
          });
        }
        current = geometry.end;
        continue;
      }
    }
    result.push(segment);
    if (segment.command === 'Z') {
      current = subpathStart;
    } else {
      current = {
        x: segment.values[segment.values.length - 2]!,
        y: segment.values[segment.values.length - 1]!,
      };
      if (segment.command === 'M') {
        subpathStart = current;
      }
    }
  }
  return serializePath(result);
}

type OffsetPathSegment =
  | {
      command: 'L';
      start: Point;
      end: Point;
      sourceStart: Point;
      sourceEnd: Point;
      tangentStart: Point;
      tangentEnd: Point;
    }
  | {
      command: 'Q';
      start: Point;
      control: Point;
      end: Point;
      sourceStart: Point;
      sourceEnd: Point;
      tangentStart: Point;
      tangentEnd: Point;
    }
  | {
      command: 'A';
      start: Point;
      end: Point;
      sourceStart: Point;
      sourceEnd: Point;
      rx: number;
      ry: number;
      angle: number;
      largeArc: number;
      sweep: number;
      tangentStart: Point;
      tangentEnd: Point;
    };

type JoinKind =
  | 'continuous-envelope'
  | 'trimmed-intersection'
  | 'round-corner'
  | 'bridge-gap'
  | 'micro-feature-suppression';

type JoinResolution = {
  kind: JoinKind;
  currentExit: Point;
  nextEntry: Point;
  joinSegments: ParsedSegment[];
};

export type BleedRuleAnchor = {
  kind: 'A' | 'B';
  side: 'left' | 'right';
  level: 'top' | 'bottom';
  point: Point;
  windowRadius: number;
};

function segmentVisualLength(segment: OffsetPathSegment): number {
  switch (segment.command) {
    case 'L':
      return pointDistance(segment.start, segment.end);
    case 'Q': {
      const midpoint = quadraticPoint(segment.start, segment.control, segment.end, 0.5);
      return (
        pointDistance(segment.start, segment.control) +
        pointDistance(segment.control, segment.end) +
        pointDistance(segment.start, midpoint) * 0.1
      );
    }
    case 'A': {
      const geometry = resolveArcGeometry(segment.start, {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      });
      if (!geometry) {
        return pointDistance(segment.start, segment.end);
      }
      return Math.max(geometry.rx, geometry.ry) * Math.abs(geometry.deltaAngle);
    }
  }
}

function segmentPrimaryTangent(segment: OffsetPathSegment): Point {
  return normalizeVector(
    segment.tangentStart.x + segment.tangentEnd.x,
    segment.tangentStart.y + segment.tangentEnd.y,
  );
}

function segmentHorizontalness(segment: OffsetPathSegment) {
  return Math.abs(segmentPrimaryTangent(segment).x);
}

function segmentVerticalness(segment: OffsetPathSegment) {
  return Math.abs(segmentPrimaryTangent(segment).y);
}

function isHorizontalShelfSegment(segment: OffsetPathSegment, distance: number) {
  return (
    segment.command === 'L' &&
    segmentVisualLength(segment) >= distance * 4 &&
    segmentHorizontalness(segment) >= 0.94
  );
}

function isDiagonalSegment(segment: OffsetPathSegment, distance: number) {
  const tangent = segmentPrimaryTangent(segment);
  return (
    segmentVisualLength(segment) >= distance * 1.2 &&
    Math.abs(tangent.x) > 0.2 &&
    Math.abs(tangent.y) > 0.2 &&
    Math.abs(tangent.x) < 0.95 &&
    Math.abs(tangent.y) < 0.95
  );
}

function pointOnOffsetSegment(segment: OffsetPathSegment, t: number): Point {
  const clampedT = Math.max(0, Math.min(1, t));
  switch (segment.command) {
    case 'L':
      return lerpPoint(segment.start, segment.end, clampedT);
    case 'Q':
      return quadraticPoint(segment.start, segment.control, segment.end, clampedT);
    case 'A': {
      const geometry = resolveArcGeometry(segment.start, {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      });
      if (!geometry) {
        return lerpPoint(segment.start, segment.end, clampedT);
      }
      return ellipsePointAtAngle(geometry, geometry.startAngle + geometry.deltaAngle * clampedT);
    }
  }
}

function tangentOnOffsetSegment(segment: OffsetPathSegment, t: number): Point {
  const clampedT = Math.max(0, Math.min(1, t));
  switch (segment.command) {
    case 'L':
      return normalizeVector(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
    case 'Q': {
      const derivative = quadraticDerivative(segment.start, segment.control, segment.end, clampedT);
      return normalizeVector(derivative.x, derivative.y);
    }
    case 'A': {
      const geometry = resolveArcGeometry(segment.start, {
        command: 'A',
        values: [
          segment.rx,
          segment.ry,
          segment.angle,
          segment.largeArc,
          segment.sweep,
          segment.end.x,
          segment.end.y,
        ],
      });
      if (!geometry) {
        return normalizeVector(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
      }
      return ellipseTangentAtAngle(geometry, geometry.startAngle + geometry.deltaAngle * clampedT);
    }
  }
}

function closestParameterOnOffsetSegment(segment: OffsetPathSegment, point: Point): number {
  if (segment.command === 'L') {
    const dx = segment.end.x - segment.start.x;
    const dy = segment.end.y - segment.start.y;
    const denominator = dx * dx + dy * dy;
    if (denominator <= Number.EPSILON) {
      return 0;
    }
    return Math.max(
      0,
      Math.min(
        1,
        ((point.x - segment.start.x) * dx + (point.y - segment.start.y) * dy) / denominator,
      ),
    );
  }

  let bestT = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  const subdivisions = 32;
  for (let step = 0; step <= subdivisions; step += 1) {
    const t = step / subdivisions;
    const candidate = pointOnOffsetSegment(segment, t);
    const distance = pointDistance(candidate, point);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestT = t;
    }
  }
  return bestT;
}

function trimOffsetSegmentEnd(segment: OffsetPathSegment, end: Point): OffsetPathSegment {
  if (pointsAlmostEqual(segment.end, end, 0.01)) {
    return segment;
  }
  const t = closestParameterOnOffsetSegment(segment, end);
  const tangentEnd = tangentOnOffsetSegment(segment, t);
  return {
    ...segment,
    end,
    tangentEnd:
      Math.abs(tangentEnd.x) <= Number.EPSILON && Math.abs(tangentEnd.y) <= Number.EPSILON
        ? normalizeVector(end.x - segment.start.x, end.y - segment.start.y)
        : tangentEnd,
  };
}

function trimOffsetSegmentStart(segment: OffsetPathSegment, start: Point): OffsetPathSegment {
  if (pointsAlmostEqual(segment.start, start, 0.01)) {
    return segment;
  }
  const t = closestParameterOnOffsetSegment(segment, start);
  const tangentStart = tangentOnOffsetSegment(segment, t);
  return {
    ...segment,
    start,
    tangentStart:
      Math.abs(tangentStart.x) <= Number.EPSILON && Math.abs(tangentStart.y) <= Number.EPSILON
        ? normalizeVector(segment.end.x - start.x, segment.end.y - start.y)
        : tangentStart,
  };
}

function trimOffsetSegmentNearAnchor(
  segment: OffsetPathSegment,
  point: Point,
  anchor: Point,
): OffsetPathSegment {
  return pointDistance(segment.start, anchor) <= pointDistance(segment.end, anchor)
    ? trimOffsetSegmentStart(segment, point)
    : trimOffsetSegmentEnd(segment, point);
}

function retreatTrimPointFromAnchor(
  segment: OffsetPathSegment,
  pivot: Point,
  anchor: Point,
  retreatDistance: number,
): Point {
  const segmentLength = Math.max(segmentVisualLength(segment), 0.001);
  const pivotT = closestParameterOnOffsetSegment(segment, pivot);
  const trimStart = pointDistance(segment.start, anchor) <= pointDistance(segment.end, anchor);
  const deltaT = Math.min(0.35, retreatDistance / segmentLength);
  const targetT = trimStart ? Math.min(1, pivotT + deltaT) : Math.max(0, pivotT - deltaT);
  return pointOnOffsetSegment(segment, targetT);
}

function matchesAnchorSide(segment: OffsetPathSegment, anchor: BleedRuleAnchor) {
  const midpoint = sourceSegmentMidpoint(segment);
  return anchor.side === 'left'
    ? midpoint.x <= anchor.point.x + 6
    : midpoint.x >= anchor.point.x - 6;
}

function matchesAnchorLevel(segment: OffsetPathSegment, anchor: BleedRuleAnchor) {
  const midpoint = sourceSegmentMidpoint(segment);
  return anchor.level === 'top'
    ? midpoint.y <= anchor.point.y + 12
    : midpoint.y >= anchor.point.y - 12;
}

function segmentHasReferenceSmallRadius(segment: OffsetPathSegment): boolean {
  if (segment.command !== 'A') {
    return false;
  }
  const minRadius = round(Math.min(Math.abs(segment.rx), Math.abs(segment.ry)));
  return MAILER_BLEED_REFERENCE_SMALL_RADII.some((radius) => Math.abs(radius - minRadius) <= 0.35);
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function buildJoinControlPoint(
  start: Point,
  end: Point,
  sharedPoint: Point,
  currentTangent: Point,
  nextTangent: Point,
  distance: number,
  pullTowardShared: boolean,
): Point {
  const midpoint = lerpPoint(start, end, 0.5);
  const fromSharedStart = normalizeVector(start.x - sharedPoint.x, start.y - sharedPoint.y);
  const fromSharedEnd = normalizeVector(end.x - sharedPoint.x, end.y - sharedPoint.y);
  const outwardBisector = normalizeVector(
    fromSharedStart.x + fromSharedEnd.x,
    fromSharedStart.y + fromSharedEnd.y,
  );
  const tangentBlend = normalizeVector(
    currentTangent.x + nextTangent.x,
    currentTangent.y + nextTangent.y,
  );
  const fallback = normalizeVector(midpoint.x - sharedPoint.x, midpoint.y - sharedPoint.y);
  const blend =
    Math.abs(outwardBisector.x) > Number.EPSILON || Math.abs(outwardBisector.y) > Number.EPSILON
      ? outwardBisector
      : Math.abs(tangentBlend.x) > Number.EPSILON || Math.abs(tangentBlend.y) > Number.EPSILON
        ? tangentBlend
        : fallback;
  const span = pointDistance(start, end);
  const lift = Math.min(distance * 1.5, Math.max(distance * 0.45, span * 0.35));
  const pushedMidpoint = {
    x: midpoint.x + blend.x * lift,
    y: midpoint.y + blend.y * lift,
  };

  if (!pullTowardShared) {
    return pushedMidpoint;
  }

  const softenTarget = lerpPoint(sharedPoint, midpoint, 0.35);
  return lerpPoint(pushedMidpoint, softenTarget, 0.6);
}

function lineParameterForPoint(origin: Point, direction: Point, point: Point): number {
  return (point.x - origin.x) * direction.x + (point.y - origin.y) * direction.y;
}

function isUsableJoinIntersection(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  intersection: Point | null,
  distance: number,
): intersection is Point {
  if (!intersection) {
    return false;
  }

  const currentAdvance = lineParameterForPoint(current.end, current.tangentEnd, intersection);
  const nextAdvance = lineParameterForPoint(next.start, next.tangentStart, intersection);
  const trimLimit = distance * 4.2;

  return (
    currentAdvance >= -distance * 0.4 &&
    nextAdvance <= distance * 0.4 &&
    pointDistance(intersection, current.end) <= trimLimit &&
    pointDistance(intersection, next.start) <= trimLimit
  );
}

function isRecoverableJoinIntersection(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  intersection: Point | null,
  distance: number,
): intersection is Point {
  if (!intersection) {
    return false;
  }

  const currentAdvance = lineParameterForPoint(current.end, current.tangentEnd, intersection);
  const nextAdvance = lineParameterForPoint(next.start, next.tangentStart, intersection);
  const trimLimit = distance * 8.5;

  return (
    currentAdvance >= -distance * 1.4 &&
    nextAdvance <= distance * 1.4 &&
    pointDistance(intersection, current.end) <= trimLimit &&
    pointDistance(intersection, next.start) <= trimLimit
  );
}

function outwardNormal(direction: Point, isClockwise: boolean): Point {
  return isClockwise ? { x: -direction.y, y: direction.x } : { x: direction.y, y: -direction.x };
}

function translatePoint(point: Point, vector: Point, distance: number): Point {
  return {
    x: point.x + vector.x * distance,
    y: point.y + vector.y * distance,
  };
}

function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y;
}

function quadraticDerivative(p0: Point, p1: Point, p2: Point, t: number): Point {
  return {
    x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
  };
}

function ellipsePointAtAngle(geometry: ResolvedArcGeometry, theta: number): Point {
  const angle = (geometry.angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);
  return {
    x: geometry.center.x + geometry.rx * cosPhi * cosTheta - geometry.ry * sinPhi * sinTheta,
    y: geometry.center.y + geometry.rx * sinPhi * cosTheta + geometry.ry * cosPhi * sinTheta,
  };
}

function ellipseTangentAtAngle(geometry: ResolvedArcGeometry, theta: number): Point {
  const angle = (geometry.angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(angle);
  const sinPhi = Math.sin(angle);
  const cosTheta = Math.cos(theta);
  const sinTheta = Math.sin(theta);
  const direction = geometry.deltaAngle < 0 ? -1 : 1;
  return normalizeVector(
    direction * (-geometry.rx * cosPhi * sinTheta - geometry.ry * sinPhi * cosTheta),
    direction * (-geometry.rx * sinPhi * sinTheta + geometry.ry * cosPhi * cosTheta),
  );
}

function preprocessBleedSourceSegments(path: string): OffsetPathSegment[] {
  const merged: OffsetPathSegment[] = [];
  for (const current of buildResolvedPathSegments(path)) {
    const previous = merged[merged.length - 1];
    // Only merge truly collinear edges. Short shallow slopes are still cut geometry.
    if (
      previous?.command === 'L' &&
      current.command === 'L' &&
      pointDistance(previous.end, current.start) < 1e-6 &&
      dot(previous.tangentEnd, current.tangentStart) > 1 - 1e-10
    ) {
      merged[merged.length - 1] = {
        ...previous,
        end: current.end,
        sourceEnd: current.sourceEnd,
        tangentEnd: current.tangentEnd,
      };
    } else {
      merged.push(current);
    }
  }
  return merged;
}

function buildResolvedPathSegments(path: string): OffsetPathSegment[] {
  const segments = parsePath(path);
  const resolved: OffsetPathSegment[] = [];
  let current: Point | null = null;
  let subpathStart: Point | null = null;

  for (const segment of segments) {
    switch (segment.command) {
      case 'M':
        current = { x: segment.values[0], y: segment.values[1] };
        subpathStart = current;
        break;
      case 'L': {
        if (!current) {
          break;
        }
        const end = { x: segment.values[0], y: segment.values[1] };
        if (pointDistance(current, end) < 1e-9) {
          break;
        }
        const tangent = normalizeVector(end.x - current.x, end.y - current.y);
        resolved.push({
          command: 'L',
          start: current,
          end,
          sourceStart: current,
          sourceEnd: end,
          tangentStart: tangent,
          tangentEnd: tangent,
        });
        current = end;
        break;
      }
      case 'Q': {
        if (!current) {
          break;
        }
        const control = { x: segment.values[0], y: segment.values[1] };
        const end = { x: segment.values[2], y: segment.values[3] };
        const tangentStart = normalizeVector(control.x - current.x, control.y - current.y);
        const tangentEnd = normalizeVector(end.x - control.x, end.y - control.y);
        const fallbackTangent = normalizeVector(end.x - current.x, end.y - current.y);
        resolved.push({
          command: 'Q',
          start: current,
          control,
          end,
          sourceStart: current,
          sourceEnd: end,
          tangentStart:
            Math.abs(tangentStart.x) <= Number.EPSILON && Math.abs(tangentStart.y) <= Number.EPSILON
              ? fallbackTangent
              : tangentStart,
          tangentEnd:
            Math.abs(tangentEnd.x) <= Number.EPSILON && Math.abs(tangentEnd.y) <= Number.EPSILON
              ? fallbackTangent
              : tangentEnd,
        });
        current = end;
        break;
      }
      case 'A': {
        if (!current) {
          break;
        }
        const geometry = resolveArcGeometry(current, segment);
        const resolvedEnd = geometry?.end ?? { x: segment.values[5], y: segment.values[6] };
        const tangentStart = geometry
          ? ellipseTangentAtAngle(geometry, geometry.startAngle)
          : normalizeVector(resolvedEnd.x - current.x, resolvedEnd.y - current.y);
        const tangentEnd = geometry
          ? ellipseTangentAtAngle(geometry, geometry.startAngle + geometry.deltaAngle)
          : normalizeVector(resolvedEnd.x - current.x, resolvedEnd.y - current.y);
        resolved.push({
          command: 'A',
          start: current,
          end: resolvedEnd,
          sourceStart: current,
          sourceEnd: resolvedEnd,
          rx: geometry?.rx ?? Math.abs(segment.values[0]),
          ry: geometry?.ry ?? Math.abs(segment.values[1]),
          angle: geometry?.angleDeg ?? segment.values[2],
          largeArc: geometry?.largeArcFlag ?? segment.values[3],
          sweep: geometry?.sweepFlag ?? segment.values[4],
          tangentStart,
          tangentEnd,
        });
        current = resolvedEnd;
        break;
      }
      case 'Z':
        // SVG closes the last edge implicitly. It needs an offset just like an explicit L.
        if (current && subpathStart && !pointsAlmostEqual(current, subpathStart, 0.001)) {
          const tangent = normalizeVector(subpathStart.x - current.x, subpathStart.y - current.y);
          resolved.push({
            command: 'L',
            start: current,
            end: subpathStart,
            sourceStart: current,
            sourceEnd: subpathStart,
            tangentStart: tangent,
            tangentEnd: tangent,
          });
        }
        current = subpathStart;
        break;
    }
  }

  return resolved;
}

/** Fit a true normal offset while preserving the tangent at every subdivision. */
function offsetCurveSegments(
  sourceAt: (parameter: number) => Point,
  tangentAt: (parameter: number) => Point,
  startParameter: number,
  endParameter: number,
  maxSpan: number,
  isClockwise: boolean,
  distance: number,
): OffsetPathSegment[] {
  const result: OffsetPathSegment[] = [];
  const sample = (parameter: number) => {
    const source = sourceAt(parameter);
    const tangent = tangentAt(parameter);
    return {
      source,
      tangent,
      point: translatePoint(source, outwardNormal(tangent, isClockwise), distance),
    };
  };
  const subdivide = (from: number, to: number, depth: number) => {
    const start = sample(from);
    const end = sample(to);
    // Intersect the endpoint tangents to preserve smooth joins between subdivisions.
    const control =
      lineIntersection(start.point, start.tangent, end.point, end.tangent) ??
      lerpPoint(start.point, end.point, 0.5);
    const middle = (from + to) / 2;
    const maxError = Math.max(
      ...[0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((t) =>
        pointDistance(
          quadraticPoint(start.point, control, end.point, t),
          sample(from + (to - from) * t).point,
        ),
      ),
    );
    // The tighter fitting tolerance also covers rounding to four decimal places.
    if (depth < 20 && (Math.abs(to - from) > maxSpan || maxError > 0.001)) {
      subdivide(from, middle, depth + 1);
      subdivide(middle, to, depth + 1);
      return;
    }
    result.push({
      command: 'Q',
      start: start.point,
      control,
      end: end.point,
      sourceStart: start.source,
      sourceEnd: end.source,
      tangentStart: start.tangent,
      tangentEnd: end.tangent,
    });
  };
  subdivide(startParameter, endParameter, 0);
  return result;
}

function buildOffsetPathSegments(path: string, distance: number): OffsetPathSegment[] {
  const resolvedSegments = preprocessBleedSourceSegments(path);
  const outline = dedupeSequentialPoints(pathToOutline(path));
  const isClockwise = signedPolygonArea(outline) < 0;

  return resolvedSegments
    .flatMap<OffsetPathSegment | null>((segment) => {
      const startNormal = outwardNormal(segment.tangentStart, isClockwise);
      const endNormal = outwardNormal(segment.tangentEnd, isClockwise);
      const offsetStart = translatePoint(segment.start, startNormal, distance);
      const offsetEnd = translatePoint(segment.end, endNormal, distance);

      switch (segment.command) {
        case 'L':
          return {
            command: 'L',
            start: offsetStart,
            end: offsetEnd,
            sourceStart: segment.sourceStart,
            sourceEnd: segment.sourceEnd,
            tangentStart: segment.tangentStart,
            tangentEnd: segment.tangentEnd,
          };
        case 'Q':
          // At the exact collapse width a concave quadratic can return to its
          // offset start. Keeping that closed excursion creates a small inward
          // loop, which has no proper interior crossing for loop cleanup to find.
          if (pointDistance(offsetStart, offsetEnd) <= 1e-6) {
            return null;
          }
          return offsetCurveSegments(
            (t) => quadraticPoint(segment.sourceStart, segment.control, segment.sourceEnd, t),
            (t) => {
              const derivative = quadraticDerivative(
                segment.sourceStart,
                segment.control,
                segment.sourceEnd,
                t,
              );
              return Math.hypot(derivative.x, derivative.y) > 1e-9
                ? normalizeVector(derivative.x, derivative.y)
                : t < 0.5
                  ? segment.tangentStart
                  : segment.tangentEnd;
            },
            0,
            1,
            0.25,
            isClockwise,
            distance,
          );
        case 'A': {
          const sourceSegment: Extract<ParsedSegment, { command: 'A' }> = {
            command: 'A',
            values: [
              segment.rx,
              segment.ry,
              segment.angle,
              segment.largeArc,
              segment.sweep,
              segment.end.x,
              segment.end.y,
            ],
          };
          const geometry = resolveArcGeometry(segment.start, sourceSegment);
          const midTheta = geometry ? geometry.startAngle + geometry.deltaAngle / 2 : 0;
          const midpoint = geometry ? ellipsePointAtAngle(geometry, midTheta) : segment.start;
          const midpointTangent = geometry
            ? ellipseTangentAtAngle(geometry, midTheta)
            : segment.tangentStart;
          const midpointNormal = outwardNormal(midpointTangent, isClockwise);
          const radialSign =
            geometry &&
            (midpoint.x - geometry.center.x) * midpointNormal.x +
              (midpoint.y - geometry.center.y) * midpointNormal.y >=
              0
              ? 1
              : -1;

          if (geometry && Math.abs(geometry.rx - geometry.ry) > 1e-6) {
            // A parallel curve of an ellipse is not another ellipse, unlike a circle.
            return offsetCurveSegments(
              (theta) => ellipsePointAtAngle(geometry, theta),
              (theta) => ellipseTangentAtAngle(geometry, theta),
              geometry.startAngle,
              geometry.startAngle + geometry.deltaAngle,
              Math.PI / 8,
              isClockwise,
              distance,
            );
          }

          // A circular inward arc vanishes once its radius is consumed by the offset.
          // An ellipse's local curvature varies; its short axis cannot decide this for the whole arc.
          if (radialSign < 0 && Math.min(segment.rx, segment.ry) <= distance + 1e-6) {
            return null;
          }

          return {
            command: 'A',
            start: offsetStart,
            end: offsetEnd,
            sourceStart: segment.sourceStart,
            sourceEnd: segment.sourceEnd,
            rx: Math.max(0.01, segment.rx + radialSign * distance),
            ry: Math.max(0.01, segment.ry + radialSign * distance),
            angle: segment.angle,
            largeArc: segment.largeArc,
            sweep: segment.sweep,
            tangentStart: segment.tangentStart,
            tangentEnd: segment.tangentEnd,
          };
        }
      }
    })
    .filter((segment): segment is OffsetPathSegment => segment !== null);
}

function offsetArcToParsedSegment(
  segment: Extract<OffsetPathSegment, { command: 'A' }>,
): Extract<ParsedSegment, { command: 'A' }> {
  return {
    command: 'A',
    values: [
      segment.rx,
      segment.ry,
      segment.angle,
      segment.largeArc,
      segment.sweep,
      segment.end.x,
      segment.end.y,
    ],
  };
}

function offsetPathSegmentToParsedSegment(segment: OffsetPathSegment): ParsedSegment {
  switch (segment.command) {
    case 'L':
      return { command: 'L', values: [segment.end.x, segment.end.y] };
    case 'Q':
      return {
        command: 'Q',
        values: [segment.control.x, segment.control.y, segment.end.x, segment.end.y],
      };
    case 'A':
      return offsetArcToParsedSegment(segment);
  }
}

function isVerticalStructuralSegment(segment: OffsetPathSegment, distance: number) {
  return (
    segment.command === 'L' &&
    segmentVisualLength(segment) >= distance * 4 &&
    segmentVerticalness(segment) >= 0.94
  );
}

function isABMicroSegment(segment: OffsetPathSegment, distance: number) {
  if (segment.command === 'A') {
    return (
      segmentHasReferenceSmallRadius(segment) && segmentVisualLength(segment) <= distance * 4.8
    );
  }
  if (segment.command !== 'L') {
    return false;
  }
  return segmentVisualLength(segment) <= distance * 3.6;
}

function buildATypeIntersection(
  leading: OffsetPathSegment,
  trailing: OffsetPathSegment,
  distance: number,
): Point | null {
  const intersection = lineIntersection(
    leading.end,
    leading.tangentEnd,
    trailing.start,
    trailing.tangentStart,
  );
  if (!intersection) {
    return null;
  }

  if (
    pointDistance(intersection, leading.start) > segmentVisualLength(leading) + distance * 6 ||
    pointDistance(intersection, leading.end) > segmentVisualLength(leading) + distance * 6 ||
    pointDistance(intersection, trailing.start) > segmentVisualLength(trailing) + distance * 6 ||
    pointDistance(intersection, trailing.end) > segmentVisualLength(trailing) + distance * 6
  ) {
    return null;
  }

  return intersection;
}

function buildAShoulderCutoff(
  leading: OffsetPathSegment,
  trailing: OffsetPathSegment,
  anchor: Point,
  distance: number,
): { cutoff: Point; intersection: Point } | null {
  const intersection = buildATypeIntersection(leading, trailing, distance);
  if (!intersection) {
    return null;
  }

  const retreatDistance = distance * 1.35;
  const leadingTrimPoint = retreatTrimPointFromAnchor(
    leading,
    intersection,
    anchor,
    retreatDistance,
  );
  const trailingTrimPoint = retreatTrimPointFromAnchor(
    trailing,
    intersection,
    anchor,
    retreatDistance,
  );

  const cutoff = lerpPoint(leadingTrimPoint, trailingTrimPoint, 0.5);
  return { cutoff, intersection };
}

function buildBTypeCorner(
  leading: OffsetPathSegment,
  trailing: OffsetPathSegment,
  distance: number,
): Point | null {
  const leadingHorizontal = isHorizontalShelfSegment(leading, distance);
  const leadingVertical = isVerticalStructuralSegment(leading, distance);
  const trailingHorizontal = isHorizontalShelfSegment(trailing, distance);
  const trailingVertical = isVerticalStructuralSegment(trailing, distance);

  if (leadingHorizontal && trailingVertical) {
    return { x: trailing.start.x, y: leading.end.y };
  }

  if (leadingVertical && trailingHorizontal) {
    return { x: leading.end.x, y: trailing.start.y };
  }

  return null;
}

function sourceSegmentMidpoint(segment: OffsetPathSegment): Point {
  return {
    x: (segment.sourceStart.x + segment.sourceEnd.x) / 2,
    y: (segment.sourceStart.y + segment.sourceEnd.y) / 2,
  };
}

function distanceFromSegmentToAnchor(segment: OffsetPathSegment, anchor: Point) {
  const midpoint = sourceSegmentMidpoint(segment);
  return Math.min(
    pointDistance(segment.sourceStart, anchor),
    pointDistance(segment.sourceEnd, anchor),
    pointDistance(midpoint, anchor),
  );
}

function nearestSegmentIndex(
  segments: readonly OffsetPathSegment[],
  indices: readonly number[],
  predicate: (segment: OffsetPathSegment) => boolean,
  anchor: Point,
) {
  const matches = indices
    .filter((index) => segments[index]! && predicate(segments[index]))
    .map((index) => ({
      index,
      distance: distanceFromSegmentToAnchor(segments[index]!, anchor),
    }))
    .sort((left, right) => left.distance - right.distance);
  return matches[0]?.index ?? null;
}

function buildAnchorPairCandidates(
  segments: readonly OffsetPathSegment[],
  indices: readonly number[],
  leadingPredicate: (segment: OffsetPathSegment) => boolean,
  trailingPredicate: (segment: OffsetPathSegment) => boolean,
  anchor: BleedRuleAnchor,
) {
  const sorted = [...indices].sort((left, right) => left - right);
  const candidates: Array<{
    leadingIndex: number;
    trailingIndex: number;
    suppressedCount: number;
    distanceScore: number;
  }> = [];

  for (const leadingIndex of sorted) {
    const leading = segments[leadingIndex];
    if (!leading || !leadingPredicate(leading)) {
      continue;
    }
    if (!matchesAnchorSide(leading, anchor) || !matchesAnchorLevel(leading, anchor)) {
      continue;
    }

    for (const trailingIndex of sorted) {
      if (trailingIndex <= leadingIndex) {
        continue;
      }
      const trailing = segments[trailingIndex];
      if (!trailing || !trailingPredicate(trailing)) {
        continue;
      }
      if (!matchesAnchorSide(trailing, anchor) || !matchesAnchorLevel(trailing, anchor)) {
        continue;
      }

      const suppressedCount = trailingIndex - leadingIndex - 1;
      if (suppressedCount < 1) {
        continue;
      }

      candidates.push({
        leadingIndex,
        trailingIndex,
        suppressedCount,
        distanceScore:
          distanceFromSegmentToAnchor(leading, anchor.point) +
          distanceFromSegmentToAnchor(trailing, anchor.point),
      });
    }
  }

  return candidates.sort((left, right) => {
    if (left.suppressedCount !== right.suppressedCount) {
      return right.suppressedCount - left.suppressedCount;
    }
    return left.distanceScore - right.distanceScore;
  });
}

function pickAnchorRange(
  segments: readonly OffsetPathSegment[],
  indices: readonly number[],
  anchor: BleedRuleAnchor,
  distance: number,
): { leadingIndex: number; trailingIndex: number } | null {
  if (anchor.kind === 'A') {
    const candidates = buildAnchorPairCandidates(
      segments,
      indices,
      (segment) =>
        (isDiagonalSegment(segment, distance) || isHorizontalShelfSegment(segment, distance)) &&
        !isABMicroSegment(segment, distance),
      (segment) =>
        (isDiagonalSegment(segment, distance) || isHorizontalShelfSegment(segment, distance)) &&
        !isABMicroSegment(segment, distance),
      anchor,
    ).filter(({ leadingIndex, trailingIndex }) => {
      const leading = segments[leadingIndex];
      const trailing = segments[trailingIndex];
      return (
        !!leading &&
        !!trailing &&
        isDiagonalSegment(leading, distance) !== isDiagonalSegment(trailing, distance)
      );
    });

    return candidates[0]
      ? {
          leadingIndex: candidates[0].leadingIndex,
          trailingIndex: candidates[0].trailingIndex,
        }
      : null;
  }

  const strategies: Record<
    `${BleedRuleAnchor['side']}-${BleedRuleAnchor['level']}`,
    {
      leadingPredicate: (segment: OffsetPathSegment) => boolean;
      trailingPredicate: (segment: OffsetPathSegment) => boolean;
    }
  > = {
    'left-top': {
      leadingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
      trailingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
    },
    'right-top': {
      leadingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
      trailingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
    },
    'left-bottom': {
      leadingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
      trailingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
    },
    'right-bottom': {
      leadingPredicate: (segment) => isHorizontalShelfSegment(segment, distance),
      trailingPredicate: (segment) => isVerticalStructuralSegment(segment, distance),
    },
  };

  const strategy = strategies[`${anchor.side}-${anchor.level}`];
  if (!strategy) {
    return null;
  }

  const candidates = buildAnchorPairCandidates(
    segments,
    indices,
    strategy.leadingPredicate,
    strategy.trailingPredicate,
    anchor,
  );

  return candidates[0]
    ? {
        leadingIndex: candidates[0].leadingIndex,
        trailingIndex: candidates[0].trailingIndex,
      }
    : null;
}

function applyABLocalRules(
  offsetSegments: readonly OffsetPathSegment[],
  distance: number,
  anchors: readonly BleedRuleAnchor[],
): OffsetPathSegment[] {
  if (offsetSegments.length < 3 || anchors.length === 0) {
    return [...offsetSegments];
  }

  const rewritten = offsetSegments.map((segment) => ({ ...segment }));
  const suppress = new Set<number>();

  for (const anchor of anchors) {
    const nearbyIndices = rewritten
      .map((segment, index) => ({
        index,
        distance: distanceFromSegmentToAnchor(segment, anchor.point),
      }))
      .filter((entry) => entry.distance <= anchor.windowRadius)
      .map((entry) => entry.index);

    if (nearbyIndices.length < 2) {
      continue;
    }

    const selectedRange = pickAnchorRange(rewritten, nearbyIndices, anchor, distance);
    if (selectedRange) {
      const { leadingIndex, trailingIndex } = selectedRange;
      const leading = rewritten[leadingIndex];
      const trailing = rewritten[trailingIndex];

      if (leading && trailing) {
        if (anchor.kind === 'A') {
          const cutoff = buildAShoulderCutoff(leading, trailing, anchor.point, distance);
          if (cutoff) {
            rewritten[leadingIndex] = trimOffsetSegmentNearAnchor(
              leading,
              cutoff.cutoff,
              anchor.point,
            );
            rewritten[trailingIndex] = trimOffsetSegmentNearAnchor(
              trailing,
              cutoff.cutoff,
              anchor.point,
            );

            for (let index = leadingIndex + 1; index < trailingIndex; index += 1) {
              suppress.add(index);
            }
            for (const index of nearbyIndices) {
              if (index === leadingIndex || index === trailingIndex) {
                continue;
              }
              if (isABMicroSegment(rewritten[index]!, distance)) {
                suppress.add(index);
              }
            }
            continue;
          }
        } else {
          const corner = buildBTypeCorner(leading, trailing, distance);
          if (corner) {
            rewritten[leadingIndex] = trimOffsetSegmentNearAnchor(leading, corner, anchor.point);
            rewritten[trailingIndex] = trimOffsetSegmentNearAnchor(trailing, corner, anchor.point);

            for (let index = leadingIndex + 1; index < trailingIndex; index += 1) {
              suppress.add(index);
            }
            continue;
          }
        }
      }
    }

    if (anchor.kind === 'A') {
      const horizontalIndex = nearestSegmentIndex(
        rewritten,
        nearbyIndices,
        (segment) => isHorizontalShelfSegment(segment, distance),
        anchor.point,
      );
      const diagonalIndex = nearestSegmentIndex(
        rewritten,
        nearbyIndices,
        (segment) => isDiagonalSegment(segment, distance),
        anchor.point,
      );
      if (horizontalIndex == null || diagonalIndex == null) {
        continue;
      }

      const cutoff = buildAShoulderCutoff(
        rewritten[horizontalIndex]!,
        rewritten[diagonalIndex]!,
        anchor.point,
        distance,
      );
      if (!cutoff) {
        continue;
      }

      rewritten[horizontalIndex] = trimOffsetSegmentNearAnchor(
        rewritten[horizontalIndex]!,
        cutoff.cutoff,
        anchor.point,
      );
      rewritten[diagonalIndex] = trimOffsetSegmentNearAnchor(
        rewritten[diagonalIndex]!,
        cutoff.cutoff,
        anchor.point,
      );

      for (const index of nearbyIndices) {
        if (index === horizontalIndex || index === diagonalIndex) {
          continue;
        }
        if (isABMicroSegment(rewritten[index]!, distance)) {
          suppress.add(index);
        }
      }
      continue;
    }

    const horizontalIndex = nearestSegmentIndex(
      rewritten,
      nearbyIndices,
      (segment) => isHorizontalShelfSegment(segment, distance),
      anchor.point,
    );
    const verticalIndex = nearestSegmentIndex(
      rewritten,
      nearbyIndices,
      (segment) => isVerticalStructuralSegment(segment, distance),
      anchor.point,
    );
    if (horizontalIndex == null || verticalIndex == null) {
      continue;
    }

    const corner = buildBTypeCorner(
      rewritten[horizontalIndex]!,
      rewritten[verticalIndex]!,
      distance,
    );
    if (!corner) {
      continue;
    }

    rewritten[horizontalIndex] = trimOffsetSegmentNearAnchor(
      rewritten[horizontalIndex]!,
      corner,
      anchor.point,
    );
    rewritten[verticalIndex] = trimOffsetSegmentNearAnchor(
      rewritten[verticalIndex]!,
      corner,
      anchor.point,
    );
    for (const index of nearbyIndices) {
      if (index === horizontalIndex || index === verticalIndex) {
        continue;
      }
      if (isABMicroSegment(rewritten[index]!, distance)) {
        suppress.add(index);
      }
    }
  }

  return rewritten.flatMap<OffsetPathSegment>((segment, index) => {
    if (suppress.has(index)) {
      return [];
    }
    if (pointDistance(segment.start, segment.end) <= 0.05) {
      return [];
    }
    return [segment];
  });
}

/** Concave trimming may consume more than the bleed width inside a narrow notch. */
function isInteriorLineIntersection(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  intersection: Point | null,
): intersection is Point {
  if (!intersection || current.command !== 'L' || next.command !== 'L') {
    return false;
  }
  return [current, next].every((segment) => {
    const length = pointDistance(segment.start, segment.end);
    const advance = lineParameterForPoint(segment.start, segment.tangentStart, intersection);
    return advance >= -0.001 && advance <= length + 0.001;
  });
}

function classifyJoinKind(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  distance: number,
  isClockwise: boolean,
  intersection: Point | null,
): JoinKind {
  const tangentAlignment = dot(current.tangentEnd, next.tangentStart);
  const turn =
    current.tangentEnd.x * next.tangentStart.y - current.tangentEnd.y * next.tangentStart.x;
  const isConvex = isClockwise ? turn < 0 : turn > 0;
  const currentLength = segmentVisualLength(current);
  const nextLength = segmentVisualLength(next);
  const shortFeature = currentLength < distance * 0.95 || nextLength < distance * 0.95;
  const steppedFeature = currentLength < distance * 1.6 || nextLength < distance * 1.6;
  const curvedJoin = current.command !== 'L' || next.command !== 'L';
  const referenceCorner =
    segmentHasReferenceSmallRadius(current) || segmentHasReferenceSmallRadius(next);
  const usableIntersection = isUsableJoinIntersection(current, next, intersection, distance);
  const recoverableIntersection = isRecoverableJoinIntersection(
    current,
    next,
    intersection,
    distance,
  );

  // Convex straight edges meet at the intersection of their true offsets.
  // Limit acute miters; a radius-d arc preserves bleed where a bevel would cut it short.
  if (isConvex && !curvedJoin) {
    const withinMiterLimit =
      intersection &&
      pointDistance(intersection, current.sourceEnd) <= distance * DIELINE_BLEED_MITER_LIMIT;
    return usableIntersection && withinMiterLimit ? 'trimmed-intersection' : 'round-corner';
  }

  if (!isConvex && isInteriorLineIntersection(current, next, intersection)) {
    return 'trimmed-intersection';
  }

  if ((Math.abs(turn) <= 1e-6 && tangentAlignment > 0) || tangentAlignment > 0.995) {
    return 'continuous-envelope';
  }

  if (
    usableIntersection &&
    tangentAlignment > 0.55 &&
    (curvedJoin || currentLength < distance * 1.2 || nextLength < distance * 1.2)
  ) {
    return 'continuous-envelope';
  }

  if (
    (usableIntersection || recoverableIntersection) &&
    (!isConvex || referenceCorner || steppedFeature)
  ) {
    return 'trimmed-intersection';
  }

  if (shortFeature || steppedFeature) {
    return 'micro-feature-suppression';
  }

  if (isConvex && tangentAlignment > 0.15 && !referenceCorner) {
    return 'round-corner';
  }

  return curvedJoin || tangentAlignment < 0.4 ? 'bridge-gap' : 'micro-feature-suppression';
}

function emitJoinPath(
  resolution: JoinResolution,
  sharedPoint: Point,
  currentTangent: Point,
  nextTangent: Point,
  distance: number,
): ParsedSegment[] {
  if (pointsAlmostEqual(resolution.currentExit, resolution.nextEntry, 0.05)) {
    return [];
  }

  const joinSpan = pointDistance(resolution.currentExit, resolution.nextEntry);
  const shortPatchJoin = joinSpan <= distance * 2.2;

  switch (resolution.kind) {
    case 'continuous-envelope':
    case 'trimmed-intersection':
      return [];
    case 'round-corner': {
      const startVector = normalizeVector(
        resolution.currentExit.x - sharedPoint.x,
        resolution.currentExit.y - sharedPoint.y,
      );
      const endVector = normalizeVector(
        resolution.nextEntry.x - sharedPoint.x,
        resolution.nextEntry.y - sharedPoint.y,
      );
      const sweep = startVector.x * endVector.y - startVector.y * endVector.x > 0 ? 1 : 0;
      return [
        {
          command: 'A',
          values: [distance, distance, 0, 0, sweep, resolution.nextEntry.x, resolution.nextEntry.y],
        },
      ];
    }
    case 'bridge-gap':
    case 'micro-feature-suppression': {
      if (shortPatchJoin) {
        return [{ command: 'L', values: [resolution.nextEntry.x, resolution.nextEntry.y] }];
      }
      const control = buildJoinControlPoint(
        resolution.currentExit,
        resolution.nextEntry,
        sharedPoint,
        currentTangent,
        nextTangent,
        distance,
        resolution.kind === 'micro-feature-suppression',
      );
      return [
        {
          command: 'Q',
          values: [control.x, control.y, resolution.nextEntry.x, resolution.nextEntry.y],
        },
      ];
    }
  }
}

function collapseReferenceShoulderJoin(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  distance: number,
): Point | null {
  const currentReferenceArc = current.command === 'A' && segmentHasReferenceSmallRadius(current);
  const nextReferenceArc = next.command === 'A' && segmentHasReferenceSmallRadius(next);
  const gap = pointDistance(current.end, next.start);

  if (gap > distance * 2.8) {
    return null;
  }

  if (currentReferenceArc && next.command === 'L') {
    return next.start;
  }

  if (current.command === 'L' && nextReferenceArc) {
    return current.end;
  }

  if (currentReferenceArc && nextReferenceArc) {
    return lerpPoint(current.end, next.start, 0.5);
  }

  return null;
}

function resolveJoinGeometry(
  current: OffsetPathSegment,
  next: OffsetPathSegment,
  sharedPoint: Point,
  distance: number,
  isClockwise: boolean,
): JoinResolution {
  if (pointsAlmostEqual(current.end, next.start, 0.05)) {
    return {
      kind: 'continuous-envelope',
      currentExit: current.end,
      nextEntry: next.start,
      joinSegments: [],
    };
  }

  if (current.command !== 'L' || next.command !== 'L') {
    // Tangent-line intersections are not generally points on either curve.
    // Moving a fitted Q endpoint there without subdividing its control polygon
    // can reverse that curve. Preserve both curves: convex joins get a radius-d
    // arc; concave joins are trimmed later at their actual curve intersections.
    const turn =
      current.tangentEnd.x * next.tangentStart.y - current.tangentEnd.y * next.tangentStart.x;
    const isConvex = isClockwise ? turn < 0 : turn > 0;
    const resolution: JoinResolution = {
      kind: isConvex ? 'round-corner' : 'bridge-gap',
      currentExit: current.end,
      nextEntry: next.start,
      joinSegments: [],
    };
    resolution.joinSegments = emitJoinPath(
      resolution,
      sharedPoint,
      current.tangentEnd,
      next.tangentStart,
      distance,
    );
    return resolution;
  }

  const intersection = lineIntersection(
    current.end,
    current.tangentEnd,
    next.start,
    next.tangentStart,
  );
  const kind = classifyJoinKind(current, next, distance, isClockwise, intersection);
  const collapsedShoulderAnchor =
    kind === 'bridge-gap' || kind === 'micro-feature-suppression'
      ? collapseReferenceShoulderJoin(current, next, distance)
      : null;
  const useIntersection =
    (kind === 'continuous-envelope' &&
      isUsableJoinIntersection(current, next, intersection, distance)) ||
    (kind === 'trimmed-intersection' &&
      (isRecoverableJoinIntersection(current, next, intersection, distance) ||
        isInteriorLineIntersection(current, next, intersection)));
  const currentExit = collapsedShoulderAnchor
    ? collapsedShoulderAnchor
    : useIntersection
      ? intersection
      : current.end;
  const nextEntry = collapsedShoulderAnchor
    ? collapsedShoulderAnchor
    : useIntersection
      ? intersection
      : next.start;

  const resolution: JoinResolution = {
    kind: collapsedShoulderAnchor ? 'continuous-envelope' : kind,
    currentExit,
    nextEntry,
    joinSegments: [],
  };
  resolution.joinSegments = emitJoinPath(
    resolution,
    sharedPoint,
    current.tangentEnd,
    next.tangentStart,
    distance,
  );
  return resolution;
}

function buildAdjustedBleedSegments(
  offsetSegments: readonly OffsetPathSegment[],
  distance: number,
  isClockwise: boolean,
): {
  adjustedSegments: OffsetPathSegment[];
  resolutions: JoinResolution[];
} {
  const adjustedSegments = offsetSegments.map((segment) => ({ ...segment }));
  const resolutions: JoinResolution[] = new Array<JoinResolution>(offsetSegments.length);

  for (let index = 0; index < adjustedSegments.length; index += 1) {
    const current = adjustedSegments[index]!;
    const nextIndex = (index + 1) % adjustedSegments.length;
    const next = adjustedSegments[nextIndex]!;
    const resolution = resolveJoinGeometry(current, next, current.sourceEnd, distance, isClockwise);

    adjustedSegments[index] = trimOffsetSegmentEnd(current, resolution.currentExit);
    adjustedSegments[nextIndex] = trimOffsetSegmentStart(next, resolution.nextEntry);
    resolutions[index] = {
      ...resolution,
      currentExit: adjustedSegments[index]!.end,
      nextEntry: adjustedSegments[nextIndex].start,
      joinSegments: emitJoinPath(
        {
          ...resolution,
          currentExit: adjustedSegments[index]!.end,
          nextEntry: adjustedSegments[nextIndex].start,
          joinSegments: [],
        },
        current.sourceEnd,
        adjustedSegments[index]!.tangentEnd,
        adjustedSegments[nextIndex].tangentStart,
        distance,
      ),
    };
  }

  return { adjustedSegments, resolutions };
}

/** Intersections with an infinite line, expressed on the original curve. */
function curveLineParameters(
  curve: Exclude<OffsetPathSegment, { command: 'L' }>,
  line: Extract<OffsetPathSegment, { command: 'L' }>,
): number[] {
  const direction = normalizeVector(line.end.x - line.start.x, line.end.y - line.start.y);
  const cross = (point: Point) => point.x * direction.y - point.y * direction.x;
  let roots: number[];
  if (curve.command === 'Q') {
    const a = cross({
      x: curve.start.x - 2 * curve.control.x + curve.end.x,
      y: curve.start.y - 2 * curve.control.y + curve.end.y,
    });
    const b = 2 * cross({ x: curve.control.x - curve.start.x, y: curve.control.y - curve.start.y });
    const c = cross({ x: curve.start.x - line.start.x, y: curve.start.y - line.start.y });
    if (Math.abs(a) < 1e-12) {
      roots = Math.abs(b) < 1e-12 ? [] : [-c / b];
    } else {
      const discriminant = b * b - 4 * a * c;
      if (discriminant < -1e-12) {
        return [];
      }
      // This form avoids cancellation when a fitted quadratic is almost a line.
      const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(Math.max(0, discriminant)));
      roots = Math.abs(q) < 1e-14 ? [-b / (2 * a)] : [q / a, c / q];
    }
  } else {
    const geometry = resolveArcGeometry(curve.start, offsetArcToParsedSegment(curve));
    if (!geometry) {
      return [];
    }
    const phi = (geometry.angleDeg * Math.PI) / 180;
    const a = geometry.rx * (Math.cos(phi) * direction.y - Math.sin(phi) * direction.x);
    const b = geometry.ry * (-Math.sin(phi) * direction.y - Math.cos(phi) * direction.x);
    const c = cross({ x: geometry.center.x - line.start.x, y: geometry.center.y - line.start.y });
    const radius = Math.hypot(a, b);
    if (radius < 1e-12 || Math.abs(c) > radius + 1e-10) {
      return [];
    }
    const phase = Math.atan2(b, a);
    const angle = Math.acos(Math.max(-1, Math.min(1, -c / radius)));
    const turn = Math.PI * 2;
    roots = [phase - angle, phase + angle].map((theta) => {
      const delta = (theta - geometry.startAngle) * Math.sign(geometry.deltaAngle);
      const normalized = ((delta % turn) + turn) % turn;
      return (normalized > turn - 1e-9 ? 0 : normalized) / Math.abs(geometry.deltaAngle);
    });
  }
  return roots
    .filter((t) => t >= -1e-9 && t <= 1 + 1e-9)
    .map((t) => Math.max(0, Math.min(1, t)))
    .sort((a, b) => a - b);
}

/** Preserve the exact retained Bezier control polygon or arc center. */
function trimOffsetCurve(
  curve: Exclude<OffsetPathSegment, { command: 'L' }>,
  from: number,
  to: number,
): OffsetPathSegment {
  const start = pointOnOffsetSegment(curve, from);
  const end = pointOnOffsetSegment(curve, to);
  const tangentStart = tangentOnOffsetSegment(curve, from);
  const tangentEnd = tangentOnOffsetSegment(curve, to);
  if (curve.command === 'Q') {
    const derivative = quadraticDerivative(curve.start, curve.control, curve.end, from);
    return {
      ...curve,
      start,
      end,
      control: translatePoint(start, derivative, (to - from) / 2),
      tangentStart,
      tangentEnd,
    };
  }
  const geometry = resolveArcGeometry(curve.start, offsetArcToParsedSegment(curve));
  return {
    ...curve,
    start,
    end,
    rx: geometry?.rx ?? curve.rx,
    ry: geometry?.ry ?? curve.ry,
    largeArc: geometry && Math.abs(geometry.deltaAngle * (to - from)) > Math.PI ? 1 : 0,
    tangentStart,
    tangentEnd,
  };
}

/** A short edge consumed by a concave join must not run back along the offset.
 * Its adjacent curve can cross the neighboring line's extension rather than the
 * finite line, so ordinary self-intersection removal cannot detect this case.
 */
function removeReversedCurveJoins(
  adjusted: ReturnType<typeof buildAdjustedBleedSegments>,
  isClockwise: boolean,
): ReturnType<typeof buildAdjustedBleedSegments> {
  let { adjustedSegments: segments, resolutions } = adjusted;
  const originalCount = segments.length;
  for (let attempt = 0; attempt < originalCount; attempt += 1) {
    let changed = false;
    const count = segments.length;
    for (let index = 0; index < count && !changed; index += 1) {
      const reversed = segments[index]!;
      if (reversed.command !== 'L') {
        continue;
      }
      const sourceDirection = normalizeVector(
        reversed.sourceEnd.x - reversed.sourceStart.x,
        reversed.sourceEnd.y - reversed.sourceStart.y,
      );
      if (
        dot(
          { x: reversed.end.x - reversed.start.x, y: reversed.end.y - reversed.start.y },
          sourceDirection,
        ) >= -1e-8
      ) {
        continue;
      }
      const previousIndex = (index + count - 1) % count;
      const nextIndex = (index + 1) % count;
      if (
        resolutions[previousIndex]!.joinSegments.length ||
        resolutions[index]!.joinSegments.length
      ) {
        continue;
      }
      const forward =
        segments[previousIndex]!.command === 'L' && segments[nextIndex]!.command !== 'L';
      const backward =
        segments[previousIndex]!.command !== 'L' && segments[nextIndex]!.command === 'L';
      if (!forward && !backward) {
        continue;
      }
      const lineIndex = forward ? previousIndex : nextIndex;
      const line = segments[lineIndex]!;
      if (line.command !== 'L') {
        continue;
      }
      const lineDirection = normalizeVector(
        line.sourceEnd.x - line.sourceStart.x,
        line.sourceEnd.y - line.sourceStart.y,
      );
      if (
        dot({ x: line.end.x - line.start.x, y: line.end.y - line.start.y }, lineDirection) <= 1e-8
      ) {
        continue;
      }
      const normal = outwardNormal(lineDirection, isClockwise);
      const removed = new Set([index]);
      let curveIndex = forward ? nextIndex : previousIndex;
      while (curveIndex !== index && curveIndex !== lineIndex) {
        const curve = segments[curveIndex]!;
        if (curve.command === 'L') {
          break;
        }
        const roots = curveLineParameters(curve, line);
        if (!forward) {
          roots.reverse();
        }
        const t = roots.find((parameter) => {
          const point = pointOnOffsetSegment(curve, parameter);
          const origin = forward ? line.end : line.start;
          const advance = dot({ x: point.x - origin.x, y: point.y - origin.y }, lineDirection);
          // Extend the surviving line and retain only the curve on its outward side.
          return (
            (forward ? advance >= -1e-7 : advance <= 1e-7) &&
            dot(tangentOnOffsetSegment(curve, parameter), normal) * (forward ? 1 : -1) > 1e-9
          );
        });
        if (t !== undefined) {
          const point = pointOnOffsetSegment(curve, t);
          segments[lineIndex] = forward ? { ...line, end: point } : { ...line, start: point };
          segments[curveIndex] = trimOffsetCurve(curve, forward ? t : 0, forward ? 1 : t);
          resolutions[forward ? lineIndex : curveIndex] = {
            kind: 'continuous-envelope',
            currentExit: point,
            nextEntry: point,
            joinSegments: [],
          };
          segments = segments.filter((_, i) => !removed.has(i));
          resolutions = resolutions.filter((_, i) => !removed.has(i));
          changed = true;
          break;
        }
        removed.add(curveIndex);
        const nextCurveIndex = (curveIndex + (forward ? 1 : count - 1)) % count;
        if (resolutions[forward ? curveIndex : nextCurveIndex]!.joinSegments.length) {
          break;
        }
        curveIndex = nextCurveIndex;
      }
    }
    if (!changed) {
      break;
    }
  }
  return { adjustedSegments: segments, resolutions };
}

function mutableSegmentLength(segment: MutablePathSegment) {
  switch (segment.command) {
    case 'L':
      return pointDistance(segment.start, segment.end);
    case 'Q': {
      const midpoint = quadraticPoint(segment.start, segment.control!, segment.end, 0.5);
      return (
        pointDistance(segment.start, segment.control!) +
        pointDistance(segment.control!, segment.end) +
        pointDistance(segment.start, midpoint) * 0.1
      );
    }
    case 'A':
      return pointDistance(segment.start, segment.end);
  }
}

function mutableSegmentDirection(segment: MutablePathSegment) {
  return normalizeVector(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
}

function mutableSegmentHorizontalness(segment: MutablePathSegment) {
  return Math.abs(mutableSegmentDirection(segment).x);
}

function mutableSegmentVerticalness(segment: MutablePathSegment) {
  return Math.abs(mutableSegmentDirection(segment).y);
}

function mutableSegmentMidpoint(segment: MutablePathSegment): Point {
  return {
    x: (segment.start.x + segment.end.x) / 2,
    y: (segment.start.y + segment.end.y) / 2,
  };
}

function mutableSegmentDistanceToPoint(segment: MutablePathSegment, point: Point) {
  const midpoint = mutableSegmentMidpoint(segment);
  return Math.min(
    pointDistance(segment.start, point),
    pointDistance(segment.end, point),
    pointDistance(midpoint, point),
  );
}

function mutableSegmentBounds(segment: MutablePathSegment) {
  return {
    minX: Math.min(segment.start.x, segment.end.x),
    maxX: Math.max(segment.start.x, segment.end.x),
    minY: Math.min(segment.start.y, segment.end.y),
    maxY: Math.max(segment.start.y, segment.end.y),
  };
}

function mutableSegmentIntersectsWindow(
  segment: MutablePathSegment,
  window: { minX: number; maxX: number; minY: number; maxY: number },
) {
  const bounds = mutableSegmentBounds(segment);
  return !(
    bounds.maxX < window.minX ||
    bounds.minX > window.maxX ||
    bounds.maxY < window.minY ||
    bounds.minY > window.maxY
  );
}

function mutableSegmentAxisDeviation(segment: MutablePathSegment, axis: 'horizontal' | 'vertical') {
  const direction = mutableSegmentDirection(segment);
  return axis === 'horizontal' ? Math.abs(direction.y) : Math.abs(direction.x);
}

function mutableSegmentDiagonalness(segment: MutablePathSegment) {
  const direction = mutableSegmentDirection(segment);
  return Math.min(Math.abs(direction.x), Math.abs(direction.y));
}

function mutableSegmentProjectionRatio(segment: MutablePathSegment, point: Point) {
  const dx = segment.end.x - segment.start.x;
  const dy = segment.end.y - segment.start.y;
  const denominator = dx * dx + dy * dy;
  if (denominator <= 1e-6) {
    return 0;
  }
  return ((point.x - segment.start.x) * dx + (point.y - segment.start.y) * dy) / denominator;
}

function trimMutableSegmentNearAnchor(segment: MutablePathSegment, point: Point, anchor: Point) {
  const trimStart = pointDistance(segment.start, anchor) <= pointDistance(segment.end, anchor);
  if (trimStart) {
    segment.start = point;
  } else {
    segment.end = point;
  }
  if (segment.command === 'A') {
    segment.command = 'L';
    segment.rx = undefined;
    segment.ry = undefined;
    segment.angle = undefined;
    segment.largeArc = undefined;
    segment.sweep = undefined;
    segment.control = undefined;
  }
}

function findAHotspotSeedIndex(segments: readonly MutablePathSegment[], hotspot: BleedRuleAnchor) {
  const seed = segments
    .map((segment, index) => ({ segment, index }))
    .filter(({ segment }) => !segment.suppress)
    .map(({ segment, index }) => ({
      index,
      segment,
      distance: mutableSegmentDistanceToPoint(segment, hotspot.point),
    }))
    .sort((left, right) => left.distance - right.distance)[0];

  return seed?.index ?? -1;
}

function buildAHotspotWindow(hotspot: BleedRuleAnchor) {
  const width = hotspot.windowRadius * 3.2;
  const halfHeight = hotspot.windowRadius * 1.35;
  const towardBody = hotspot.windowRadius * 1.2;

  return {
    minX: hotspot.point.x - width,
    maxX: hotspot.point.x + width,
    minY: hotspot.level === 'top' ? hotspot.point.y - halfHeight : hotspot.point.y - towardBody,
    maxY: hotspot.level === 'top' ? hotspot.point.y + towardBody : hotspot.point.y + halfHeight,
  };
}

function collectAHotspotChain(
  segments: readonly MutablePathSegment[],
  hotspot: BleedRuleAnchor,
  seedIndex: number,
) {
  const window = buildAHotspotWindow(hotspot);
  const maxStep = 8;
  let minIndex = seedIndex;
  let maxIndex = seedIndex;

  while (minIndex > 0 && seedIndex - minIndex < maxStep) {
    const nextIndex = minIndex - 1;
    if (!mutableSegmentIntersectsWindow(segments[nextIndex]!, window)) {
      break;
    }
    minIndex = nextIndex;
  }

  while (maxIndex < segments.length - 1 && maxIndex - seedIndex < maxStep) {
    const nextIndex = maxIndex + 1;
    if (!mutableSegmentIntersectsWindow(segments[nextIndex]!, window)) {
      break;
    }
    maxIndex = nextIndex;
  }

  return segments
    .map((segment, index) => ({ segment, index }))
    .filter(
      ({ segment, index }) =>
        !segment.suppress &&
        index >= minIndex &&
        index <= maxIndex &&
        mutableSegmentIntersectsWindow(segment, window),
    );
}

function resolveAHotspotPair(
  segments: readonly MutablePathSegment[],
  hotspot: BleedRuleAnchor,
): {
  horizontal: { segment: MutablePathSegment; index: number };
  diagonal: { segment: MutablePathSegment; index: number };
  intersection: Point;
} | null {
  const seedIndex = findAHotspotSeedIndex(segments, hotspot);
  if (seedIndex < 0) {
    return null;
  }

  const chain = collectAHotspotChain(segments, hotspot, seedIndex);
  if (chain.length < 4) {
    return null;
  }

  const windowScale = hotspot.windowRadius / 42;
  const lengthScale = Math.min(1, windowScale);
  const minHorizLen = 12 * lengthScale;
  const minDiagonalLen = 14 * lengthScale;
  const minDiagonalArcRadius = 8 * windowScale;

  const horizontalCandidates = chain.filter(({ segment }) => {
    return (
      segment.command === 'L' &&
      mutableSegmentLength(segment) >= minHorizLen &&
      mutableSegmentHorizontalness(segment) >= 0.9
    );
  });

  const diagonalCandidates = chain.filter(({ segment }) => {
    if (segment.command !== 'L' && segment.command !== 'A') {
      return false;
    }
    if (mutableSegmentLength(segment) < minDiagonalLen) {
      return false;
    }
    if (mutableSegmentDiagonalness(segment) < 0.1) {
      return false;
    }
    if (segment.command === 'A') {
      const maxR = Math.max(segment.rx ?? 0, segment.ry ?? 0);
      if (maxR < minDiagonalArcRadius) {
        return false;
      }
    }
    return true;
  });

  let best: {
    horizontal: { segment: MutablePathSegment; index: number };
    diagonal: { segment: MutablePathSegment; index: number };
    intersection: Point;
    score: number;
  } | null = null;

  for (const horizontal of horizontalCandidates) {
    for (const diagonal of diagonalCandidates) {
      if (horizontal.index === diagonal.index) {
        continue;
      }
      const minIndex = Math.min(horizontal.index, diagonal.index);
      const maxIndex = Math.max(horizontal.index, diagonal.index);
      const gap = maxIndex - minIndex - 1;
      if (gap < 1 || gap > 4) {
        continue;
      }

      const bridge = chain.filter(({ index }) => index > minIndex && index < maxIndex);
      if (bridge.length !== gap) {
        continue;
      }
      if (
        bridge.some(({ segment }) => {
          if (segment.command === 'L') {
            return mutableSegmentLength(segment) >= 20 * windowScale;
          }
          if (segment.command === 'A') {
            return Math.max(segment.rx ?? 0, segment.ry ?? 0) >= 30 * windowScale;
          }
          return false;
        })
      ) {
        continue;
      }

      const intersection = lineIntersection(
        horizontal.segment.start,
        mutableSegmentDirection(horizontal.segment),
        diagonal.segment.start,
        mutableSegmentDirection(diagonal.segment),
      );
      if (!intersection) {
        continue;
      }

      const hotspotWindow = buildAHotspotWindow(hotspot);
      const slack = hotspot.windowRadius * 0.5;
      if (
        intersection.x < hotspotWindow.minX - slack ||
        intersection.x > hotspotWindow.maxX + slack ||
        intersection.y < hotspotWindow.minY - slack ||
        intersection.y > hotspotWindow.maxY + slack
      ) {
        continue;
      }
      if (pointDistance(intersection, hotspot.point) > hotspot.windowRadius * 2.0) {
        continue;
      }

      const horizontalProjection = mutableSegmentProjectionRatio(horizontal.segment, intersection);
      const diagonalProjection = mutableSegmentProjectionRatio(diagonal.segment, intersection);
      if (
        horizontalProjection < -0.6 ||
        horizontalProjection > 1.6 ||
        diagonalProjection < -0.6 ||
        diagonalProjection > 1.6
      ) {
        continue;
      }

      const distanceScore =
        mutableSegmentDistanceToPoint(horizontal.segment, hotspot.point) +
        mutableSegmentDistanceToPoint(diagonal.segment, hotspot.point);
      const bridgeScore = bridge.reduce(
        (total, { segment }) => total + mutableSegmentLength(segment),
        0,
      );
      const directionScore =
        mutableSegmentAxisDeviation(horizontal.segment, 'horizontal') * 20 +
        Math.abs(
          mutableSegmentHorizontalness(diagonal.segment) -
            mutableSegmentVerticalness(diagonal.segment),
        ) *
          10;
      const score =
        distanceScore +
        bridgeScore * 0.8 +
        gap * 8 +
        directionScore -
        (mutableSegmentLength(horizontal.segment) + mutableSegmentLength(diagonal.segment)) * 0.02;

      if (!best || score < best.score) {
        best = { horizontal, diagonal, intersection, score };
      }
    }
  }

  if (!best) {
    return null;
  }

  return {
    horizontal: best.horizontal,
    diagonal: best.diagonal,
    intersection: best.intersection,
  };
}

function truncateBleedTailAtHotspots(path: string, hotspots: readonly BleedRuleAnchor[]) {
  const segments = pathToMutableSegments(path);

  for (const hotspot of hotspots) {
    const resolved = resolveAHotspotPair(segments, hotspot);
    if (!resolved) {
      continue;
    }

    const { horizontal, diagonal, intersection } = resolved;

    const minIndex = Math.min(horizontal.index, diagonal.index);
    const maxIndex = Math.max(horizontal.index, diagonal.index);
    if (maxIndex - minIndex < 2) {
      continue;
    }

    trimMutableSegmentNearAnchor(horizontal.segment, intersection, hotspot.point);
    trimMutableSegmentNearAnchor(diagonal.segment, intersection, hotspot.point);

    for (let index = minIndex + 1; index < maxIndex; index += 1) {
      segments[index]!.suppress = true;
    }
  }

  return mutableSegmentsToPath(segments);
}

export function buildBleedPathFromCutPath(
  cutPath: string,
  distance: number,
  anchors: readonly BleedRuleAnchor[],
): string {
  const offsetSegments = applyABLocalRules(
    buildOffsetPathSegments(cutPath, distance),
    distance,
    anchors,
  );
  if (offsetSegments.length === 0) {
    return cutPath;
  }

  const outline = dedupeSequentialPoints(pathToOutline(cutPath));
  const isClockwise = signedPolygonArea(outline) < 0;
  const { adjustedSegments, resolutions } = removeReversedCurveJoins(
    buildAdjustedBleedSegments(offsetSegments, distance, isClockwise),
    isClockwise,
  );
  const pathSegments: ParsedSegment[] = [
    { command: 'M', values: [adjustedSegments[0]!.start.x, adjustedSegments[0]!.start.y] },
  ];

  for (let index = 0; index < adjustedSegments.length; index += 1) {
    const current = adjustedSegments[index]!;
    pathSegments.push(offsetPathSegmentToParsedSegment(current));
    pathSegments.push(...resolutions[index]!.joinSegments);
  }

  pathSegments.push({ command: 'Z', values: [] });
  return truncateBleedTailAtHotspots(
    serializePath(pathSegments),
    anchors.filter((anchor) => anchor.kind === 'A'),
  );
}
