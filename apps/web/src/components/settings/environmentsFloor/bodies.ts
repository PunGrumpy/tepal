import type { FloorShape } from "@t3tools/client-runtime/environments-floor";
import { type Box3, BufferAttribute, BufferGeometry, Color, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { paintGeometry } from "./kit";

/**
 * A body is one solid: a function below zero inside it. Its skin, its shading and where the eyes
 * lie all come from that function, so nothing can show a seam. Sizes are in units of the app
 * icon, where a head is about 12 wide.
 */
type Solid = (x: number, y: number, z: number) => number;
type Outline = (x: number, y: number) => number;
type Corner = readonly [x: number, y: number];

/** From icon units to floor units. */
export const BODY_UNIT = 0.0575;

const roundedBox =
  (width: number, height: number, radius: number): Outline =>
  (x, y) => {
    const a = Math.abs(x) - width / 2 + radius;
    const b = Math.abs(y) - height / 2 + radius;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - radius;
  };

const polygon =
  (corners: ReadonlyArray<Corner>): Outline =>
  (x, y) => {
    let nearest = Infinity;
    let sign = 1;
    corners.forEach(([ax, ay], index) => {
      const [bx, by] = corners.at(index - 1)!;
      const [ex, ey, wx, wy] = [bx - ax, by - ay, x - ax, y - ay];
      const along = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
      nearest = Math.min(nearest, (wx - ex * along) ** 2 + (wy - ey * along) ** 2);
      const crossed = [y >= ay, y < by, ex * wy > ey * wx];
      if (crossed.every(Boolean) || !crossed.some(Boolean)) sign = -sign;
    });
    return sign * Math.sqrt(nearest);
  };

/** An outline grown by a radius in every direction, with a slightly domed front. */
const plump =
  (outline: Outline, radius: number, half = 5.65): Solid =>
  (x, y, z) =>
    Math.hypot(
      Math.max(outline(x, y), 0),
      Math.max(Math.abs(z) - (half - radius) + (x * x + y * y) * 0.006, 0),
    ) - radius;

type Ball = readonly [x: number, y: number, radius: number, z?: number];

/** Round lumps melted into each other; `reach` is how far the melt goes. */
export const melt =
  (balls: ReadonlyArray<Ball>, reach: number, flat = 1): Solid =>
  (x, y, z) => {
    let sum = 0;
    for (const [bx, by, radius, bz = 0] of balls) {
      sum += Math.exp(-(Math.hypot(x - bx, y - by, (z - bz) * flat) - radius) / reach);
    }
    return -reach * Math.log(sum);
  };

const join =
  (one: Solid, other: Solid, reach: number): Solid =>
  (x, y, z) =>
    -reach * Math.log(Math.exp(-one(x, y, z) / reach) + Math.exp(-other(x, y, z) / reach));

function teardrop(across: number, up: number): number {
  const [low, high, height] = [8.3, 1.9, 10.6];
  const slope = (low - high) / height;
  const side = Math.sqrt(1 - slope * slope);
  const along = up * side - across * slope;
  if (along < 0) return Math.hypot(across, up) - low;
  if (along > side * height) return Math.hypot(across, up - height) - high;
  return across * side + up * slope - low;
}

interface Body {
  readonly solid: Solid;
  /** How far up the eyes sit, and their size. */
  readonly eyes: readonly [up: number, size: number];
  /** How far they may wander before they would slide off, as a share of a full head's. */
  readonly reach: number;
  readonly detail: readonly [around: number, down: number];
}

const DETAIL = [72, 48] as const;
const SMALL_FACE = { reach: 0.62, detail: DETAIL };
const FULL_FACE = { eyes: [0, 0.98], reach: 1, detail: DETAIL } as const;

const HEXAGON = Array.from({ length: 6 }, (_, index): Corner => {
  const angle = (index * Math.PI) / 3;
  return [Math.sin(angle) * 5.9, Math.cos(angle) * 5.9];
});
const TRIANGLE: ReadonlyArray<Corner> = [
  [0, 6.4],
  [-7.3, -4.6],
  [7.3, -4.6],
];
const CLOUD_LUMPS: ReadonlyArray<Ball> = [
  [-1, 5, 5.2],
  [-7.6, 0.4, 4.1],
  [7.7, -0.4, 4.2],
  [-3.6, -4, 4],
  [3.8, -4.1, 4],
  [5.2, 4.4, 3.9],
];

const BODIES: Record<FloorShape, Body> = {
  round: { solid: plump((x, y) => Math.hypot(x, y) - 4.8, 4.8), ...FULL_FACE },
  head: { solid: plump(roundedBox(11, 9, 1.6), 4.5), ...FULL_FACE },
  tablet: { solid: plump(roundedBox(13, 5.4, 2.4), 4.5), ...FULL_FACE },
  hex: { solid: plump(polygon(HEXAGON), 4.8), ...FULL_FACE },
  wedge: { solid: plump(polygon(TRIANGLE), 4.4), eyes: [-2.4, 0.86], ...SMALL_FACE },
  drop: {
    solid: (x, y, z) => teardrop(Math.hypot(x, z * 1.45), y + 1.8) * 0.8,
    eyes: [-2, 0.86],
    ...SMALL_FACE,
  },
  cloud: {
    // The lumps go round a smooth pad, so the eyes never cross a dip.
    solid: join(
      melt(CLOUD_LUMPS, 0.36, 0.95),
      plump((x, y) => roundedBox(7, 1.4, 0.7)(x - 0.6, y + 0.7), 4.3, 6.4),
      0.42,
    ),
    eyes: [-0.5, 0.92],
    reach: 0.6,
    detail: [112, 76],
  },
};

/** A sphere pulled onto the solid's surface, shaded by the solid's own slope. */
export function skin(
  solid: Solid,
  unit: number,
  reach: readonly [x: number, y: number, z: number],
  [around, down]: readonly [around: number, down: number] = DETAIL,
): BufferGeometry {
  const geometry = new SphereGeometry(1, around, down);
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const nudge = 0.02;
  for (let index = 0; index < position.count; index += 1) {
    const dx = position.getX(index) * reach[0];
    const dy = position.getY(index) * reach[1];
    const dz = position.getZ(index) * reach[2];
    const depth = surface((at) => solid(dx * at, dy * at, dz * at), 3, 26);
    const [x, y, z] = [dx * depth, dy * depth, dz * depth];
    const nx = solid(x + nudge, y, z) - solid(x - nudge, y, z);
    const ny = solid(x, y + nudge, z) - solid(x, y - nudge, z);
    const nz = solid(x, y, z + nudge) - solid(x, y, z - nudge);
    const length = Math.hypot(nx, ny, nz) || 1;
    position.setXYZ(index, x * unit, y * unit, z * unit);
    normal.setXYZ(index, nx / length, ny / length, nz / length);
  }
  geometry.deleteAttribute("uv");
  geometry.computeBoundingBox();
  return geometry;
}

/** How far out a line from inside a solid leaves it. */
function surface(at: (distance: number) => number, limit: number, steps: number): number {
  let inside = 0;
  let outside = limit;
  for (let step = 0; step < steps; step += 1) {
    const middle = (inside + outside) / 2;
    if (at(middle) < 0) inside = middle;
    else outside = middle;
  }
  return inside;
}

const FRONT_CELL = 0.35;
const FRONT_COLUMNS = 72;

/** The front of a solid above a point, or null beside it. Worked out once for each spot. */
function frontOf(solid: Solid) {
  const known = new Map<number, number | null>();
  const exact = (x: number, y: number) =>
    solid(x, y, 0) > 0 ? null : surface((z) => solid(x, y, z), 16, 13);
  const corner = (column: number, row: number) => {
    const key = (row + FRONT_COLUMNS / 2) * FRONT_COLUMNS + column + FRONT_COLUMNS / 2;
    let depth = known.get(key);
    if (depth === undefined) {
      depth = exact(column * FRONT_CELL, row * FRONT_CELL);
      known.set(key, depth);
    }
    return depth;
  };
  return (x: number, y: number): number | null => {
    const column = Math.floor(x / FRONT_CELL);
    const row = Math.floor(y / FRONT_CELL);
    const right = x / FRONT_CELL - column;
    const up = y / FRONT_CELL - row;
    const a = corner(column, row);
    const b = corner(column + 1, row);
    const c = corner(column, row + 1);
    const d = corner(column + 1, row + 1);
    if (a === null || b === null || c === null || d === null) return exact(x, y);
    return (a * (1 - right) + b * right) * (1 - up) + (c * (1 - right) + d * right) * up;
  };
}

export interface BodyForm {
  /** Body and feet, standing on y 0. */
  readonly geometry: BufferGeometry;
  readonly reach: number;
  /** Lays a pair of eyes on the body, looking `(ex, ey)` icon units aside. An open lid is 1. */
  readonly layEyes: (eyes: BufferGeometry, ex: number, ey: number, lid: number) => void;
}

const FOOT_SHADE = new Color(0.7, 0.7, 0.7);
const WHITE = new Color(1, 1, 1);
/** Feet stay put under a body that squashes about this height. */
export const BODY_LIFT = 0.1;

const forms = new Map<FloorShape, BodyForm>();

/** Worked out once a shape. The numbers outlive a scene; `releaseBodies` frees the copies on its GPU. */
export function bodyForm(shape: FloorShape): BodyForm {
  let form = forms.get(shape);
  if (form === undefined) {
    form = makeForm(BODIES[shape]);
    forms.set(shape, form);
  }
  return form;
}

export function releaseBodies(): void {
  for (const form of forms.values()) form.geometry.dispose();
}

function makeForm({ solid, eyes: [up, size], reach, detail }: Body): BodyForm {
  const body = skin(solid, BODY_UNIT, [10, 9, 6], detail);
  const rise = -(body.boundingBox satisfies Box3 | null)!.min.y;
  body.translate(0, rise, 0);
  const feet = [-0.17, 0.17].map((x) => {
    const foot = new SphereGeometry(0.105, 20, 14).scale(1, 0.85, 1.3);
    foot.deleteAttribute("uv");
    return paintGeometry(foot.translate(x, 0.075 - BODY_LIFT, 0.05), FOOT_SHADE);
  });
  const frontAt = frontOf(solid);
  return {
    geometry: mergeGeometries([paintGeometry(body, WHITE), ...feet], false),
    reach,
    layEyes: (eyes, ex, ey, lid) => {
      const position = eyes.getAttribute("position");
      const flat = eyes.getAttribute("flat");
      const width = (1 - Math.abs(ex) * 0.03) * size;
      const height = lid * (1 - Math.abs(ey) * 0.025) * size;
      const [cos, sin] = [Math.cos(ex * 0.03), Math.sin(ex * 0.03)];
      for (let index = 0; index < position.count; index += 1) {
        const a = flat.getX(index) * width;
        const b = (flat.getY(index) - 0.5) * height;
        const x = a * cos + b * sin + ex;
        const y = b * cos - a * sin + 0.5 * size + up + ey;
        const z = (frontAt(x, y) ?? 0) + 0.09;
        position.setXYZ(index, x * BODY_UNIT, y * BODY_UNIT + rise, z * BODY_UNIT);
      }
      position.needsUpdate = true;
    },
  };
}

const EYE_RADIUS = 1.375;
const EYES = {
  open: [
    [
      [-1.75, 2],
      [-1.75, -1],
    ],
    [
      [3.75, 2],
      [3.75, -1],
    ],
  ],
  shut: [
    [
      [-3.4, -0.2],
      [-1.4, -0.2],
    ],
    [
      [3.4, -0.2],
      [5.4, -0.2],
    ],
  ],
} as const;

/** A pair of eyes in icon units: rounded strokes cut into thin rows, so they can lie on a curve. */
export function eyePair(kind: keyof typeof EYES): BufferGeometry {
  const points: number[] = [];
  const index: number[] = [];
  const caps = Array.from({ length: 9 }, (_, step) => Math.cos((step * Math.PI) / 18));
  for (const [[ax, ay], [bx, by]] of EYES[kind]) {
    const length = Math.hypot(bx - ax, by - ay);
    const [dx, dy] = [(bx - ax) / length, (by - ay) / length];
    const half = (off: number) => EYE_RADIUS * Math.sqrt(Math.max(0, 1 - off * off));
    const rows = [
      ...caps.map((off) => [-EYE_RADIUS * off, half(off)] as const),
      ...[0, 1, 2, 3, 4, 5].map((step) => [(length * step) / 5, EYE_RADIUS] as const),
      ...caps.toReversed().map((off) => [length + EYE_RADIUS * off, half(off)] as const),
    ];
    const first = points.length / 3;
    rows.forEach(([along, wide], row) => {
      [-1, -0.5, 0, 0.5, 1].forEach((side, column) => {
        points.push(ax + dx * along + dy * wide * side, ay + dy * along - dx * wide * side, 0);
        if (row === 0 || column === 0) return;
        const at = first + row * 5 + column;
        index.push(at - 6, at - 5, at - 1, at - 5, at, at - 1);
      });
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("flat", new BufferAttribute(new Float32Array(points), 3));
  geometry.setIndex(index);
  return geometry;
}
