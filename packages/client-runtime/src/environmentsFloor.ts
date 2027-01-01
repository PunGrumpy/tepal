import type { ConnectionRouteKind } from "./connection/index.ts";
import {
  fleetMainRoutes,
  fleetMoreNodeId,
  fleetTwoWayLinks,
  isLinkEdge,
  linkNeedsAttention,
  type FleetEnvironmentNode,
  type FleetFocus,
  type FleetGraph,
  type FleetLinkEdge,
  type FleetNode,
  type FleetPoint,
  type FleetRect,
  type FleetRouteEdge,
  type FleetStack,
} from "./environmentsMap.ts";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";

/** What stands on a pad. Crates are a folded group, or the machines of one that are not drawn. */
export type FloorModel = EnvironmentMachineKind | "app" | "crates";

export type FloorShape = "round" | "head" | "hex" | "tablet" | "wedge" | "drop" | "cloud";
export type FloorTint = "violet" | "blue" | "pink" | "teal" | "lime";

/**
 * Who minds a machine this app is added to. The face is that machine's connection, never what
 * an agent on it is doing.
 */
export interface FloorResident {
  readonly shape: FloorShape;
  readonly tint: FloorTint;
  readonly face: "awake" | "waiting" | "asleep";
}

/** How this app reaches a machine. The kind is the lane's pattern, the state its colour and gaps. */
export interface FloorLane {
  readonly kind: ConnectionRouteKind;
  readonly state: "live" | "trying" | "down";
  /** Corners on the ground, from the app to the machine's socket. */
  readonly path: ReadonlyArray<readonly [x: number, z: number]>;
}

export interface FloorItem {
  /** A node's id, a stack's id, or `fleetMoreNodeId` of one. */
  readonly id: string;
  readonly model: FloorModel;
  /** The middle of its pad. The app stands at 0, 0; the camera looks from +x, +z. */
  readonly x: number;
  readonly z: number;
  readonly row: "back" | "middle" | "front";
  readonly powered: boolean;
  /** How many machines it stands for. */
  readonly count: number;
  readonly resident: FloorResident | null;
  readonly lane: FloorLane | null;
}

/** What one machine may do on another, overhead. A pair linked both ways shares one cable. */
export interface FloorCable {
  readonly id: string;
  /** Every link it stands for: two for a pair, several for a group. */
  readonly edgeIds: ReadonlyArray<string>;
  /** Item ids, so a machine inside a folded group is that group. */
  readonly from: string;
  readonly to: string;
  readonly twoWay: boolean;
  readonly readOnly: boolean;
  readonly health: "ok" | "expiring" | "down";
  readonly start: readonly [x: number, z: number];
  readonly end: readonly [x: number, z: number];
  /** How far it swings to one side on its way, to pass the faces instead of crossing them. */
  readonly bend: number;
}

export interface FloorPlan {
  readonly items: ReadonlyArray<FloorItem>;
  readonly cables: ReadonlyArray<FloorCable>;
  readonly bounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  /** Where the wooden front floor begins; null when nothing stands on it. */
  readonly frontZ: number | null;
}

/** The size of a pad, and of the space each kind of thing takes on one. */
export const FLOOR_PAD = { width: 3.3, depth: 2.75 } as const;
/** The app's head, the only thing tall and close enough to hide a machine behind it. */
export const FLOOR_APP_HEAD = { width: 2.35, depth: 1.35, bottom: 0.3, top: 2.42 } as const;
/** The camera a fitted view starts from. It has no perspective, so only the angle matters. */
export const FLOOR_CAMERA = { azimuth: 0.52, elevation: 0.64 } as const;
/** How far a machine stands from the middle of its pad, away from the lane that comes in. */
const FLOOR_SETBACK = 0.25;

const COLUMN = 3.75;
const ROW = 3.9;
const ROW_MAX = 5;
const LANE_STEP = 0.26;
/** Clear ground on each side of the lanes that run between the app and a row. */
const AISLE_EDGE = 0.31;
const PAD_EDGE = FLOOR_PAD.depth / 2;
/** From the edge of a pad in to the end of its lane. */
const LANE_INSET = 0.12;
const FLOOR_EDGE = 0.25;

const MODEL_TOPS = {
  app: 2.45,
  server: 1.8,
  cloud: 2.45,
  laptop: 1.7,
  desktop: 1.75,
  linux: 1.75,
  "mac-mini": 1.75,
  "mac-studio": 1.75,
} as const satisfies Record<Exclude<FloorModel, "crates">, number>;

/** Crates drawn for a group, however many machines it stands for. */
export const FLOOR_CRATES_MAX = 9;

export function floorItemTop(item: Pick<FloorItem, "model" | "count">): number {
  if (item.model !== "crates") return MODEL_TOPS[item.model];
  return item.count > 7 ? 1.75 : item.count > 4 ? 1.2 : 0.65;
}

/** Where a machine stands, a little off the middle of its pad. */
export const floorMachineZ = (item: Pick<FloorItem, "z" | "row">) =>
  item.z + (item.row === "back" ? -FLOOR_SETBACK : item.row === "front" ? FLOOR_SETBACK : 0);

/** Where a machine's resident stands: to its right, or its left at the far left of the back. */
export function floorResidentSpot(item: Pick<FloorItem, "x" | "z" | "row">) {
  const left = item.row === "back" && item.x < -1;
  return {
    x: item.x + (left ? -1.42 : 1.4),
    z: floorMachineZ(item) + (item.row === "back" ? 0.82 : 0.78),
    side: left ? (-1 as const) : (1 as const),
  };
}

/** Where a point on the floor lands in the picture, in floor units: u to the right, v up. */
export function floorProjection(azimuth: number) {
  const [sinA, cosA] = [Math.sin(azimuth), Math.cos(azimuth)];
  const [sinE, cosE] = [Math.sin(FLOOR_CAMERA.elevation), Math.cos(FLOOR_CAMERA.elevation)];
  return (x: number, y: number, z: number) => ({
    u: x * cosA - z * sinA,
    v: y * cosE - (x * sinA + z * cosA) * sinE,
  });
}

function floorExtent(plan: FloorPlan, azimuth: number) {
  const project = floorProjection(azimuth);
  const { minX, maxX, minZ, maxZ } = plan.bounds;
  const points = [
    ...[minX, maxX].flatMap((x) => [minZ, maxZ].map((z) => project(x, -0.45, z))),
    ...plan.items.flatMap((item) => {
      const top = floorItemTop(item) + 0.15;
      return [-1.2, 1.2].map((dx) => project(item.x + dx, top, item.z - 0.6));
    }),
  ];
  const us = points.map((point) => point.u);
  const vs = points.map((point) => point.v);
  return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
}

/** Canvas pixels kept clear round a fitted floor. Labels stand above what they name. */
export const FLOOR_MARGIN = { x: 24, top: 57, bottom: 21 } as const;
const MARGIN_X = FLOOR_MARGIN.x * 2;
const MARGIN_Y = FLOOR_MARGIN.top + FLOOR_MARGIN.bottom;
const SCALE_MAX = 72;

/** The view that holds the whole floor: the picture point at the canvas middle, and its scale. */
export function fitFloor(plan: FloorPlan, azimuth: number, width: number, height: number) {
  const { u0, u1, v0, v1 } = floorExtent(plan, azimuth);
  const scale = Math.max(
    1,
    Math.min((width - MARGIN_X) / (u1 - u0), (height - MARGIN_Y) / (v1 - v0), SCALE_MAX),
  );
  return {
    u: (u0 + u1) / 2,
    v: (v0 + v1) / 2,
    width: u1 - u0,
    height: v1 - v0,
    /** Canvas pixels to one floor unit. */
    scale,
  };
}

const COMPUTERS: ReadonlySet<EnvironmentMachineKind> = new Set([
  "linux",
  "desktop",
  "laptop",
  "mac-mini",
  "mac-studio",
]);

const SHAPES: ReadonlyArray<FloorShape> = ["round", "head", "hex", "tablet", "wedge", "drop"];
const CLOUD_SHAPES: ReadonlyArray<FloorShape> = ["cloud"];
const TINTS: ReadonlyArray<FloorTint> = ["violet", "blue", "pink", "teal", "lime"];

function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return (hash ^ (hash >>> 13)) >>> 0;
}

/**
 * A body and colour for each environment, starting from what its id asks for. Colours are shared
 * last and no two are alike. Goes by id, as the order environments load in differs each time.
 */
function residentLooks(environments: ReadonlyArray<FleetEnvironmentNode>) {
  const looks = new Map<string, Pick<FloorResident, "shape" | "tint">>();
  const byId = [...environments].sort((left, right) => (left.id < right.id ? -1 : 1));
  for (const { id, machine } of byId) {
    const shapes = machine === "cloud" ? CLOUD_SHAPES : SHAPES;
    const pairs = shapes.length * TINTS.length;
    const first = hashText(id) % pairs;
    const taken = [...looks.values()];
    const crowding = ({ shape, tint }: Pick<FloorResident, "shape" | "tint">) => {
      const sameTint = taken.filter((look) => look.tint === tint);
      const same = sameTint.filter((look) => look.shape === shape).length;
      const sameShape = taken.filter((look) => look.shape === shape).length;
      return same * 1e6 + sameTint.length * 1e3 + sameShape;
    };
    let best: { readonly look: Pick<FloorResident, "shape" | "tint">; readonly score: number };
    for (let step = 0; step < pairs; step += 1) {
      const at = (first + step) % pairs;
      const look = {
        shape: shapes[at % shapes.length]!,
        tint: TINTS[Math.floor(at / shapes.length)]!,
      };
      const score = crowding(look);
      if (step === 0 || score < best!.score) best = { look, score };
    }
    looks.set(id, best!.look);
  }
  return looks;
}

function residentFace(node: FleetEnvironmentNode): FloorResident["face"] {
  if (!node.enabled) return "asleep";
  switch (node.phase) {
    case "connected":
      return "awake";
    case "connecting":
    case "reconnecting":
      return "waiting";
    default:
      return "asleep";
  }
}

function laneState(route: FleetRouteEdge): FloorLane["state"] | null {
  switch (route.state) {
    case "in-use":
      return "live";
    case "trying":
      return "trying";
    case "down":
    case "refused":
      return "down";
    default:
      return null;
  }
}

type Thing = Pick<FloorItem, "id" | "model" | "powered" | "count" | "resident"> & {
  readonly route: FleetRouteEdge | null;
  /** An environment has room for a lane even while it has none, so its state moves nothing. */
  readonly lane: boolean;
};

/** Everything that gets a pad, the machines this app is added to first: they stand nearest. */
function fleetThings(graph: FleetGraph, stacks: ReadonlyArray<FleetStack>): Thing[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const environments = graph.nodes.filter((node) => node.kind === "environment");
  const looks = residentLooks(environments);
  const mains = fleetMainRoutes(graph);
  const answering = new Set(
    graph.edges
      .filter(isLinkEdge)
      .filter((edge) => edge.health.kind === "reachable")
      .map((edge) => edge.to),
  );
  const thing = (node: FleetNode): Thing => {
    const base = { id: node.id, count: 1, resident: null, route: null, lane: false };
    switch (node.kind) {
      case "client":
        return { ...base, model: "app", powered: true };
      case "target":
        return { ...base, model: "server", powered: answering.has(node.id) };
      case "connect":
        return { ...base, model: node.machine ?? "server", powered: false };
      case "environment":
        return {
          ...base,
          model: node.machine ?? "server",
          powered: node.enabled && node.phase === "connected",
          resident: { ...looks.get(node.id)!, face: residentFace(node) },
          route: mains.get(node.id) ?? null,
          lane: true,
        };
    }
  };
  const crates = (id: string, count: number, powered: boolean): Thing => ({
    id,
    model: "crates",
    count,
    powered,
    resident: null,
    route: null,
    lane: false,
  });
  const folded = new Set(stacks.flatMap((stack) => stack.memberIds));
  const kinds: ReadonlyArray<FleetNode["kind"]> = ["client", "environment", "connect", "target"];
  const loose = kinds.flatMap((kind) =>
    graph.nodes.filter((node) => node.kind === kind && !folded.has(node.id)).map(thing),
  );
  const grouped = stacks.flatMap((stack) => {
    const powered = stack.reachable > 0;
    const pile = crates(stack.id, stack.memberIds.length, powered);
    if (!stack.expanded) return [pile];
    const rest = stack.memberIds.length - stack.shownIds.length;
    return [
      pile,
      ...stack.shownIds.flatMap((id) => {
        const node = byId.get(id);
        return node === undefined ? [] : [thing(node)];
      }),
      ...(rest > 0 ? [crates(fleetMoreNodeId(stack.id), rest, powered)] : []),
    ];
  });
  return [...loose, ...grouped];
}

function balancedRows<T>(all: ReadonlyArray<T>): T[][] {
  const count = Math.ceil(all.length / ROW_MAX);
  const rows: T[][] = [];
  let start = 0;
  for (let row = 0; row < count; row += 1) {
    const size = Math.ceil((all.length - start) / (count - row));
    rows.push(all.slice(start, start + size));
    start += size;
  }
  return rows;
}

/** Whether the app's head stands between a point and the default camera. */
function behindAppHead(x: number, y: number, z: number): boolean {
  const { azimuth, elevation } = FLOOR_CAMERA;
  const { width, depth, bottom, top } = FLOOR_APP_HEAD;
  const slabs = [
    [x, Math.sin(azimuth) * Math.cos(elevation), -width / 2, width / 2],
    [y, Math.sin(elevation), bottom, top],
    [z, Math.cos(azimuth) * Math.cos(elevation), -depth / 2, depth / 2],
  ] as const;
  const enter = Math.max(0, ...slabs.map(([from, step, low]) => (low - from) / step));
  const leave = Math.min(...slabs.map(([from, step, , high]) => (high - from) / step));
  return enter < leave;
}

type Placed = Thing & Pick<FloorItem, "x" | "z" | "row"> & { readonly depth: number };

function placeRows(
  rows: ReadonlyArray<ReadonlyArray<Thing>>,
  row: "back" | "front",
  gap: number,
  shift: number,
): Placed[] {
  const widest = rows[0]?.length ?? 0;
  const away = row === "back" ? -1 : 1;
  // Every row keeps to the same columns, so the ground between two of them is free for lanes.
  return rows.flatMap((things, depth) => {
    const first = Math.floor((widest - things.length) / 2);
    return things.map((thing, index) => ({
      ...thing,
      row,
      depth,
      x: shift + (first + index - (widest - 1) / 2) * COLUMN,
      z: away * (gap + depth * ROW),
    }));
  });
}

/** Points that must show: the feet of the machine, its resident, and the socket of its lane. */
function mustShow(item: Placed): Array<readonly [x: number, y: number, z: number]> {
  const resident = floorResidentSpot(item);
  const socket = laneSocket(item);
  const machineZ = floorMachineZ(item) + 0.5;
  return [
    ...[-1.15, 1.15].map((dx) => [item.x + dx, 0.05, machineZ] as const),
    ...[-0.24, 0.24].flatMap((dx) =>
      [-0.1, 0.1].map((dz) => [socket.x + dx, 0.05, socket.z + dz] as const),
    ),
    ...[-0.6, 0.6].flatMap((dx) =>
      [0.1, 1.1].map((y) => [resident.x + dx, y, resident.z] as const),
    ),
  ];
}

/**
 * The smallest step to the side that brings every machine of the back out from behind the head.
 * What the head hides is narrower than the space between two columns, so there is one.
 */
function clearOfAppHead(place: (shift: number) => Placed[]): Placed[] {
  for (let step = 0; step <= COLUMN / 2; step += 0.05) {
    for (const shift of [step, -step]) {
      const placed = place(shift);
      if (!placed.some((item) => mustShow(item).some((point) => behindAppHead(...point)))) {
        return placed;
      }
    }
  }
  return place(0);
}

/**
 * The end of a machine's lane. In the first row of the back it is straight ahead; anywhere else
 * something nearer the camera would cover it there, so it moves to the right.
 */
function laneSocket(item: Pick<Placed, "x" | "z" | "row" | "depth">) {
  const toApp = item.row === "back" ? 1 : -1;
  const aside = item.row === "front" ? 1.2 : item.depth > 0 ? 0.98 : 0;
  return { x: item.x + aside, z: item.z + toApp * (PAD_EDGE - LANE_INSET) };
}

/** Room for `count` lanes side by side, at most `width` across, counted from the middle. */
const laneOffset = (index: number, count: number, width: number) =>
  (index - (count - 1) / 2) * Math.min(LANE_STEP, width / Math.max(1, count - 1));

/** How wide the ground the lanes turn on is: about half of a side's lanes go each way. */
const aisleWidth = (things: ReadonlyArray<Thing>) =>
  Math.max(0.45, Math.floor(things.filter((thing) => thing.lane).length / 2) * LANE_STEP);

/**
 * A path to every environment on one side, no two crossing. Lanes leave the app in the order of
 * the ways they turn into, and the one going furthest turns first.
 */
function lanePaths(items: ReadonlyArray<Placed>): ReadonlyMap<string, FloorLane["path"]> {
  const corridors = Math.max(0, ...items.map((item) => item.depth));
  const lanes = items
    .filter((item) => item.lane)
    .map((item) => ({
      item,
      socket: laneSocket(item),
      turn:
        item.depth === 0
          ? laneSocket(item).x
          : item.x + COLUMN / 2 + laneOffset(item.depth - 1, corridors, 0.4),
    }))
    .sort((left, right) => left.turn - right.turn);
  const trunkOf = (index: number) => laneOffset(index, lanes.length, 2.6);
  const left = lanes.filter(({ turn }, index) => turn < trunkOf(index)).length;
  const tracks = Math.max(left, lanes.length - left);
  const trackStep = Math.min(LANE_STEP, aisleWidth(items) / Math.max(1, tracks - 1));
  const paths = new Map<string, FloorLane["path"]>();
  lanes.forEach(({ item, socket, turn }, index) => {
    const away = item.row === "back" ? -1 : 1;
    const trunk = trunkOf(index);
    const track = index < left ? index : lanes.length - 1 - index;
    const aisle = away * (PAD_EDGE + AISLE_EDGE + track * trackStep);
    const corner = socket.z - away * 0.8;
    paths.set(item.id, [
      [trunk, away * (PAD_EDGE - 0.35)],
      [trunk, aisle],
      [turn, aisle],
      ...(item.depth === 0
        ? []
        : ([
            [turn, corner],
            [socket.x, corner],
          ] as const)),
      [socket.x, socket.z],
    ]);
  });
  return paths;
}

const linkHealth = (edges: ReadonlyArray<FleetLinkEdge>): FloorCable["health"] =>
  edges.some((edge) => edge.health.kind !== "reachable")
    ? "down"
    : edges.some((edge) => linkNeedsAttention(edge.health))
      ? "expiring"
      : "ok";

/** The part of a pad's edge cable posts may take: clear of the lane's socket and the resident. */
function postRange(item: Placed, side: number): readonly [first: number, last: number] {
  if (item.row === "front") return side === 1 ? [0.4, 0.86] : [0.55, 1.5];
  if (side === 1 && item.depth > 0) return [0.3, 0.64];
  return item.resident !== null && floorResidentSpot(item).side === side
    ? [0.45, 0.86]
    : [0.55, 1.5];
}

/** Where a cable is fixed to its posts. */
const FLOOR_POST_TOP = 0.77;

/** The four points of the curve a cable hangs in. */
export function floorCableCurve({ start, end, bend }: Pick<FloorCable, "start" | "end" | "bend">) {
  const [dx, dz] = [end[0] - start[0], end[1] - start[1]];
  const span = Math.hypot(dx, dz) || 1;
  const height = FLOOR_POST_TOP + 1.1 + span * 0.24;
  // Seen from the front, a cable passes the app's face near its front end, so it swings out there.
  const swing = ([, z]: readonly [number, number]) =>
    bend * (start[1] * end[1] < 0 && z < 0 ? 0.25 : 1);
  const [out, back] = [swing(start), swing(end)];
  return [
    [start[0], FLOOR_POST_TOP, start[1]],
    [start[0] + dx * 0.12 - (dz / span) * out, height, start[1] + dz * 0.12 + (dx / span) * out],
    [end[0] - dx * 0.12 - (dz / span) * back, height, end[1] - dz * 0.12 + (dx / span) * back],
    [end[0], FLOOR_POST_TOP, end[1]],
  ] as const;
}

/** Everyone's face as seen from the fitted view, with room round it for a cable's width. */
const facesInView = (items: ReadonlyArray<Placed>) =>
  items.flatMap((item) => {
    if (item.model === "app") {
      const { width, depth, bottom, top } = FLOOR_APP_HEAD;
      return [
        {
          x: item.x,
          z: item.z + depth / 2,
          reach: width / 2 + 0.1,
          bottom,
          top: top + 0.1,
          weight: 100,
        },
      ];
    }
    if (item.resident === null) return [];
    const { x, z } = floorResidentSpot(item);
    return [{ x, z: z + 0.4, reach: 0.6, bottom: 0.1, top: 1.15, weight: 1 }];
  });

/** With more cables than this, only the ones in question are drawn. */
const CABLES_SHOWN_MAX = 12;

const BENDS = Array.from({ length: 19 }, (_, step) => (step === 0 ? [0] : [step, -step]))
  .flat()
  .map((step) => step * 0.5);

type CableEnds = Pick<FloorCable, "start" | "end">;
type PicturePoint = ReturnType<ReturnType<typeof floorProjection>>;

const CABLE_STEPS = 40;

/** A cable as the fitted view shows it. */
function cableInView(ends: CableEnds, bend: number): PicturePoint[] {
  const project = floorProjection(FLOOR_CAMERA.azimuth);
  const [a, b, c, d] = floorCableCurve({ ...ends, bend });
  return Array.from({ length: CABLE_STEPS + 1 }, (_, index) => {
    const t = index / CABLE_STEPS;
    const along = (axis: 0 | 1 | 2) =>
      a[axis] * (1 - t) ** 3 +
      3 * b[axis] * t * (1 - t) ** 2 +
      3 * c[axis] * t ** 2 * (1 - t) +
      d[axis] * t ** 3;
    return project(along(0), along(1), along(2));
  });
}

/** Whether a straight piece of cable touches a box, even between its two ends. */
function entersBox(
  from: readonly [number, number],
  to: readonly [number, number],
  box: readonly [readonly [number, number], readonly [number, number]],
) {
  let [enter, leave] = [0, 1];
  for (const axis of [0, 1] as const) {
    const [low, high] = box[axis];
    const step = to[axis] - from[axis];
    if (step === 0) {
      if (from[axis] < low || from[axis] > high) return false;
      continue;
    }
    const [a, b] = [(low - from[axis]) / step, (high - from[axis]) / step];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave;
}

function facesCrossed(points: ReadonlyArray<PicturePoint>, faces: ReturnType<typeof facesInView>) {
  const project = floorProjection(FLOOR_CAMERA.azimuth);
  let cost = 0;
  for (const { x, z, reach, bottom, top, weight } of faces) {
    const [low, high, side] = [
      project(x, bottom, z),
      project(x, top, z),
      project(x + reach, bottom, z),
    ];
    const slope = (side.v - low.v) / (side.u - low.u);
    // Leaning the picture back makes the face an upright box.
    const box = points.map(({ u, v }) => [u - low.u, v - (u - low.u) * slope] as const);
    const within = [
      [low.u - side.u, side.u - low.u],
      [low.v, high.v],
    ] as const;
    const crosses = box.some((to, index) => index > 0 && entersBox(box[index - 1]!, to, within));
    if (crosses) cost += weight;
  }
  return cost;
}

/** How often two cables cross in the picture, looking at every fourth point. */
function crossings(a: ReadonlyArray<PicturePoint>, b: ReadonlyArray<PicturePoint>): number {
  const side = (p: PicturePoint, q: PicturePoint, r: PicturePoint) =>
    (q.u - p.u) * (r.v - p.v) - (q.v - p.v) * (r.u - p.u) > 0;
  let count = 0;
  for (let i = 4; i <= CABLE_STEPS; i += 4) {
    for (let j = 4; j <= CABLE_STEPS; j += 4) {
      const [p, q, r, s] = [a[i - 4]!, a[i]!, b[j - 4]!, b[j]!];
      if (side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)) count += 1;
    }
  }
  return count;
}

/**
 * Bends every cable off this app's face, and off a resident's or across fewer other cables where
 * that is not far. A crowded floor never shows them all, so there they only mind the faces.
 */
function cableBends(cables: ReadonlyArray<CableEnds>, faces: ReturnType<typeof facesInView>) {
  const together = cables.length <= CABLES_SHOWN_MAX;
  const ways = cables.map((ends) =>
    BENDS.map((bend) => {
      const points = cableInView(ends, bend);
      return { bend, points, cost: facesCrossed(points, faces) + Math.abs(bend) * 0.6 };
    }),
  );
  const cheapest = (
    options: (typeof ways)[number],
    extra: (way: (typeof options)[number]) => number,
  ) => {
    let best = { way: options[0]!, cost: Infinity };
    for (const way of options) {
      if (way.cost >= best.cost) continue;
      const cost = way.cost + extra(way);
      if (cost < best.cost) best = { way, cost };
    }
    return best.way;
  };
  const chosen = ways.map((options) => cheapest(options, () => 0));
  // Each picked its way alone; twice round lets them make room for each other.
  for (let round = 0; together && round < 2; round += 1) {
    ways.forEach((options, index) => {
      chosen[index] = cheapest(options, ({ points }) =>
        chosen.reduce(
          (sum, other, at) => (at === index ? sum : sum + crossings(points, other.points) * 1.5),
          0,
        ),
      );
    });
  }
  return chosen.map(({ bend }) => bend);
}

function fleetCables(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack>,
  items: ReadonlyArray<Placed>,
): FloorCable[] {
  const at = new Map(items.map((item) => [item.id, item]));
  const groupOf = new Map<string, string>();
  for (const stack of stacks) {
    const group = stack.expanded ? fleetMoreNodeId(stack.id) : stack.id;
    for (const id of stack.memberIds) if (!at.has(id)) groupOf.set(id, group);
  }
  const itemOf = (id: string) => groupOf.get(id) ?? id;
  const pairs = fleetTwoWayLinks(graph);
  const cables = new Map<string, { from: Placed; to: Placed; edges: FleetLinkEdge[] }>();
  for (const edge of graph.edges.filter(isLinkEdge)) {
    if (pairs.get(edge.id)?.back === edge) continue;
    const from = at.get(itemOf(edge.from));
    const to = at.get(itemOf(edge.to));
    if (from === undefined || to === undefined || from === to) continue;
    const id = `link:${from.id}>${to.id}`;
    const edges = [edge, ...(pairs.has(edge.id) ? [pairs.get(edge.id)!.back] : [])];
    const held = cables.get(id);
    if (held === undefined) cables.set(id, { from, to, edges });
    else held.edges.push(...edges);
  }

  // Sides and order go by the picture, not the ground: then no two cables start out crossed.
  const project = floorProjection(FLOOR_CAMERA.azimuth);
  const across = (item: Placed, other: Placed) =>
    project(other.x, 0, other.z).u - project(item.x, 0, item.z).u;
  const ends = [...cables.values()].map(({ from, to }) => {
    const post = (item: Placed, other: Placed) => {
      const reach = across(item, other);
      return { item, side: reach < 0 ? -1 : 1, reach: Math.abs(reach) };
    };
    return { start: post(from, to), end: post(to, from) };
  });
  const posts = Map.groupBy(
    ends.flatMap(({ start, end }) => [start, end]).sort((a, b) => a.reach - b.reach),
    ({ item, side }) => `${side}${item.id}`,
  );
  const postAt = (post: (typeof ends)[number]["start"]) => {
    const { item, side } = post;
    const taken = posts.get(`${side}${item.id}`)!;
    const [first, last] = postRange(item, side);
    const step = Math.min(0.34, (last - first) / Math.max(1, taken.length - 1));
    return [
      item.x + side * (first + taken.indexOf(post) * step),
      item.z + (item.row === "back" ? 1 : -1) * (PAD_EDGE - 0.24),
    ] as const;
  };
  const fixed = ends.map(({ start, end }) => ({ start: postAt(start), end: postAt(end) }));
  const bends = cableBends(fixed, facesInView(items));
  return [...cables].map(([id, { from, to, edges }], index) => ({
    id,
    edgeIds: edges.map((edge) => edge.id),
    from: from.id,
    to: to.id,
    twoWay: edges.some((edge) => pairs.has(edge.id)),
    readOnly: edges.every((edge) => edge.link.access === "read-only"),
    health: linkHealth(edges),
    ...fixed[index]!,
    bend: bends[index]!,
  }));
}

/** Where everything stands. Positions depend only on the fleet's shape, not on its health. */
export function planFleetFloor(graph: FleetGraph, stacks: ReadonlyArray<FleetStack>): FloorPlan {
  const [app, ...machines] = fleetThings(graph, stacks);
  const isComputer = ({ model }: Thing) =>
    model !== "app" && model !== "crates" && COMPUTERS.has(model);
  const backRows = balancedRows(machines.filter((thing) => !isComputer(thing)));
  const frontRows = balancedRows(machines.filter(isComputer));
  const gap = (rows: Thing[][]) => FLOOR_PAD.depth + 2 * AISLE_EDGE + aisleWidth(rows.flat());
  const back = clearOfAppHead((shift) => placeRows(backRows, "back", gap(backRows), shift));
  const front = placeRows(frontRows, "front", gap(frontRows), 0);
  const placed: Placed[] = [
    ...(app === undefined ? [] : [{ ...app, x: 0, z: 0, row: "middle" as const, depth: 0 }]),
    ...back,
    ...front,
  ];
  const paths = new Map([...lanePaths(back), ...lanePaths(front)]);

  const lanes = [...paths.values()].flat();
  const minX = Math.min(...placed.map((item) => item.x - FLOOR_PAD.width / 2));
  const maxX = Math.max(
    ...placed.map((item) => item.x + FLOOR_PAD.width / 2),
    ...lanes.map(([x]) => x + 0.15),
  );
  const extra = Math.max(0, 5 - (maxX - minX)) / 2 + FLOOR_EDGE;
  const minZ = Math.min(...placed.map((item) => item.z)) - PAD_EDGE - FLOOR_EDGE;
  const maxZ = Math.max(...placed.map((item) => item.z)) + PAD_EDGE + FLOOR_EDGE;
  return {
    items: placed.map(({ route, lane: _lane, depth: _depth, ...item }) => {
      const state = route === null ? null : laneState(route);
      const path = paths.get(item.id);
      return {
        ...item,
        lane:
          route === null || state === null || path === undefined
            ? null
            : { kind: route.routeKind, state, path },
      };
    }),
    cables: fleetCables(graph, stacks, placed),
    bounds: { minX: minX - extra, maxX: maxX + extra, minZ, maxZ },
    frontZ: frontRows.length === 0 ? null : gap(frontRows) - PAD_EDGE - 0.28,
  };
}

export type FloorCableTone = "plain" | "out" | "in" | "quiet" | "hidden";

/** What selecting or pointing at something changes, without building anything again. */
export interface FloorLight {
  readonly cables: ReadonlyMap<string, FloorCableTone>;
  /** Items whose lane keeps its full colour. */
  readonly lanes: ReadonlySet<string>;
  /** The item with an outline round its pad. */
  readonly ring: string | null;
  /** The two ends of a selected link, who look at each other. */
  readonly pair: readonly [string, string] | null;
}

function focusedItem(plan: FloorPlan, focus: FleetFocus | null): string | null {
  if (focus === null || focus.kind === "edge") return null;
  return plan.items.some((item) => item.id === focus.id) ? focus.id : null;
}

const focusedCable = (plan: FloorPlan, focus: FleetFocus | null) =>
  focus?.kind === "edge"
    ? plan.cables.find((cable) => cable.edgeIds.includes(focus.id))
    : undefined;

const isApp = (plan: FloorPlan, id: string) =>
  plan.items.some((item) => item.id === id && item.model === "app");

/**
 * Cables follow what is pointed at, then what is selected. Lanes, the ring and the pair follow
 * the selection alone. Something the floor does not draw counts as nothing.
 */
export function lightFloor(
  plan: FloorPlan,
  focus: {
    readonly selection: FleetFocus | null;
    readonly pointed: FleetFocus | null;
    /** The item whose cables a crowded floor shows while nothing is in question. */
    readonly home?: string | null;
  },
): FloorLight {
  const near = focus.pointed ?? focus.selection;
  const nearItem = focusedItem(plan, near);
  const nearCable = focusedCable(plan, near);
  const crowded = plan.cables.length > CABLES_SHOWN_MAX;
  const tone = (cable: FloorCable): FloorCableTone => {
    // A link in question keeps the colour of its health; a machine's own links take a direction.
    if (cable === nearCable) return "plain";
    // A two-way cable is one this machine can work through, whichever end it is.
    if (nearItem !== null && (cable.from === nearItem || (cable.twoWay && cable.to === nearItem))) {
      return "out";
    }
    if (nearItem !== null && cable.to === nearItem) return "in";
    const atRest = nearItem === null && nearCable === undefined;
    if (atRest && focus.home != null && [cable.from, cable.to].includes(focus.home)) return "plain";
    if (crowded && cable.health === "ok") return "hidden";
    return atRest ? "plain" : "quiet";
  };

  const ring = focusedItem(plan, focus.selection);
  const chosen = focusedCable(plan, focus.selection);
  const all = ring === null ? chosen === undefined : isApp(plan, ring);
  return {
    cables: new Map(plan.cables.map((cable) => [cable.id, tone(cable)])),
    lanes: new Set(
      plan.items
        .filter((item) => item.lane !== null && (all || item.id === ring))
        .map((item) => item.id),
    ),
    ring,
    pair: chosen === undefined ? null : [chosen.from, chosen.to],
  };
}

export interface FloorLabel {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** The point on the canvas it names. */
  readonly anchor: FleetPoint;
  /** Room between the label and its anchor. */
  readonly lift: number;
}

const LABEL_EDGE = 6;
const LABEL_GAP = 4;

/** From nearest to furthest: a little up with small steps aside, then down past the anchor. */
const LABEL_STEPS: ReadonlyArray<readonly [dx: number, dy: number]> = [
  ...Array.from({ length: 38 }, (_, step) =>
    [0, 24, -24, 48, -48].map((dx) => [dx, -step * 4] as const),
  ).flat(),
  ...Array.from({ length: 65 }, (_, step) =>
    [0, 40, -40, 90, -90, 150, -150].map((dx) => [dx, step * 4] as const),
  ).flat(),
];

/** Past these a label is too far from its machine to be worth a face left uncovered. */
const LABEL_NEAR = 5 * 14;

const near = (a: FleetRect, b: FleetRect, gap: number) =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;

/**
 * Puts every label near its anchor, inside the canvas and clear of the others. One whose anchor
 * is out of view is left out. `kept` holds, by id, how far the label's top left corner was from
 * its anchor the last time: a label holds that while it still fits, so turning does not shuffle
 * them. `faces` are left uncovered where there is room beside them.
 */
export function placeFloorLabels(
  labels: ReadonlyArray<FloorLabel>,
  canvas: { readonly width: number; readonly height: number },
  kept: ReadonlyMap<string, FleetPoint>,
  faces: ReadonlyArray<FleetRect> = [],
): ReadonlyMap<string, FleetRect> {
  const placed = new Map<string, FleetRect>();
  const inView = labels
    .filter(
      ({ anchor }) =>
        anchor.x >= 0 && anchor.x <= canvas.width && anchor.y >= 0 && anchor.y <= canvas.height,
    )
    .sort((left, right) => right.anchor.y - left.anchor.y || (left.id < right.id ? -1 : 1));
  for (const { id, width, height, anchor, lift } of inView) {
    const maxX = Math.max(LABEL_EDGE, canvas.width - width - LABEL_EDGE);
    const maxY = Math.max(LABEL_EDGE, canvas.height - height - LABEL_EDGE);
    const rectAt = (x: number, y: number): FleetRect => ({
      x: Math.min(maxX, Math.max(LABEL_EDGE, x)),
      y,
      width,
      height,
    });
    const free = (rect: FleetRect) =>
      rect.y >= LABEL_EDGE &&
      rect.y <= maxY &&
      ![...placed.values()].some((other) => near(rect, other, LABEL_GAP));
    const clear = (rect: FleetRect) => free(rect) && !faces.some((face) => near(rect, face, 0));
    const x = anchor.x - width / 2;
    const y = Math.min(maxY, Math.max(LABEL_EDGE, anchor.y - lift - height));
    const anywhere = () => {
      let best: FleetRect | undefined;
      let nearest = Infinity;
      for (let top = LABEL_EDGE; top <= maxY; top += 8) {
        for (let left = LABEL_EDGE; left <= maxX; left += 8) {
          const distance = Math.hypot(left - x, top - y);
          if (distance >= nearest || !free(rectAt(left, top))) continue;
          nearest = distance;
          best = rectAt(left, top);
        }
      }
      return best;
    };
    const offset = kept.get(id);
    const held =
      offset === undefined ? undefined : rectAt(anchor.x + offset.x, anchor.y + offset.y);
    const steps = LABEL_STEPS.map(([dx, dy]) => rectAt(x + dx, y + dy));
    placed.set(
      id,
      held !== undefined && free(held)
        ? held
        : (steps.slice(0, LABEL_NEAR).find(clear) ??
            steps.find(free) ??
            anywhere() ??
            rectAt(x, y)),
    );
  }
  return placed;
}

const CANVAS_HEIGHT = { min: 360, max: 760 } as const;
/** How big a floor unit is drawn where the width allows it, so one machine is not a poster. */
const CANVAS_SCALE = 53;

/** The height the canvas takes at a width, before anything has been drawn. */
export function floorCanvasHeight(plan: FloorPlan, width: number): number {
  const fit = fitFloor(plan, FLOOR_CAMERA.azimuth, width, Infinity);
  const height = fit.height * Math.min(fit.scale, CANVAS_SCALE) + MARGIN_Y;
  return Math.round(Math.min(CANVAS_HEIGHT.max, Math.max(CANVAS_HEIGHT.min, height)));
}
