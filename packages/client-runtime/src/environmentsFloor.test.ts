import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  fitFloor,
  floorCableCurve,
  FLOOR_APP_HEAD,
  FLOOR_CAMERA,
  floorCanvasHeight,
  floorItemTop,
  floorMachineZ,
  floorProjection,
  floorResidentSpot,
  lightFloor,
  placeFloorLabels,
  planFleetFloor,
  type FloorItem,
  type FloorLabel,
  type FloorPlan,
} from "./environmentsFloor.ts";
import {
  buildFleetGraph,
  fleetEnvironmentNodeId,
  fleetMoreNodeId,
  fleetStacks,
  type FleetEnvironmentInput,
  type FleetRect,
} from "./environmentsMap.ts";

const now = DateTime.makeUnsafe("2026-11-19T12:00:00.000Z");
const id = (value: string) => EnvironmentId.make(value);
const node = (value: string) => fleetEnvironmentNodeId(id(value));
const range = (count: number) => Array.from({ length: count }, (_, index) => index);

const link = (target: string, overrides: Partial<PeerLinkSummary> = {}): PeerLinkSummary => ({
  environmentId: id(target),
  label: target,
  urls: [`https://${target}.example.ts.net`],
  access: "full-access",
  linkedAt: DateTime.makeUnsafe("2026-11-01T00:00:00.000Z"),
  expiresAt: DateTime.makeUnsafe("2027-01-01T00:00:00.000Z"),
  lastReachedAt: null,
  lastError: null,
  status: "reachable",
  ...overrides,
});

const environment = (
  name: string,
  links: ReadonlyArray<PeerLinkSummary> = [],
  overrides: Partial<FleetEnvironmentInput> = {},
): FleetEnvironmentInput => ({
  environmentId: id(name),
  label: name,
  machine: "server",
  phase: "connected",
  enabled: true,
  routes: [{ id: "tailnet", kind: "tailnet" }],
  activeRouteId: "tailnet",
  refusedRouteIds: [],
  offersLinks: true,
  canWriteAccess: true,
  hasLinkAddress: true,
  outgoing: { state: "loaded", links },
  ...overrides,
});

const plan = (
  environments: ReadonlyArray<FleetEnvironmentInput>,
  expanded: ReadonlySet<string> = new Set(),
) => {
  const graph = buildFleetGraph({ clientLabel: "This app", environments, now });
  const stacks = fleetStacks(graph, expanded);
  return { ...planFleetFloor(graph, stacks), stacks };
};

const fleet = (servers: number, laptops: number) => [
  ...range(servers).map((index) =>
    environment(`server-${index}`, [], { machine: index % 3 === 1 ? "cloud" : "server" }),
  ),
  ...range(laptops).map((index) => environment(`laptop-${index}`, [], { machine: "laptop" })),
];

type Box = readonly [x: number, y: number, z: number, width: number, height: number, depth: number];
type Point = { readonly u: number; readonly v: number };

/** Eight corners in the picture the default camera takes, and the outline round them. */
function outline([x, y, z, width, height, depth]: Box): Point[] {
  const project = floorProjection(FLOOR_CAMERA.azimuth);
  const points = [-0.5, 0.5]
    .flatMap((i) =>
      [0, 1].flatMap((j) =>
        [-0.5, 0.5].map((k) => project(x + i * width, y + j * height, z + k * depth)),
      ),
    )
    .sort((a, b) => a.u - b.u || a.v - b.v);
  const half = (sorted: ReadonlyArray<Point>) => {
    const chain: Point[] = [];
    for (const point of sorted) {
      while (chain.length > 1 && !turnsLeft(chain.at(-2)!, chain.at(-1)!, point)) chain.pop();
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return [...half(points), ...half(points.slice().reverse())];
}
const turnsLeft = (a: Point, b: Point, c: Point) =>
  (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u) > 0;

/** Share of one box's outline that another's covers, by sampling. */
function covered(box: Box, by: Box): number {
  const inside = (polygon: ReadonlyArray<Point>, point: Point) =>
    polygon.every((corner, index) =>
      turnsLeft(corner, polygon[(index + 1) % polygon.length]!, point),
    );
  const own = outline(box);
  const other = outline(by);
  const span = (values: ReadonlyArray<number>, step: number) =>
    Math.min(...values) + ((Math.max(...values) - Math.min(...values)) * (step + 0.5)) / 40;
  const us = own.map((point) => point.u);
  const vs = own.map((point) => point.v);
  const samples = range(40)
    .flatMap((i) => range(40).map((j) => ({ u: span(us, i), v: span(vs, j) })))
    .filter((point) => inside(own, point));
  return samples.filter((point) => inside(other, point)).length / samples.length;
}

const appHead: Box = [
  0,
  FLOOR_APP_HEAD.bottom,
  0,
  FLOOR_APP_HEAD.width,
  FLOOR_APP_HEAD.top - FLOOR_APP_HEAD.bottom,
  FLOOR_APP_HEAD.depth,
];

const back = (floor: FloorPlan) => floor.items.filter((item) => item.row === "back");
const item = (floor: FloorPlan, itemId: string): FloorItem =>
  floor.items.find((entry) => entry.id === itemId)!;

const overlaps = (a: FleetRect, b: FleetRect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function labelsAt(floor: FloorPlan, width: number) {
  const height = floorCanvasHeight(floor, width);
  const fit = fitFloor(floor, FLOOR_CAMERA.azimuth, width, height);
  const project = floorProjection(FLOOR_CAMERA.azimuth);
  const labels = floor.items.map((entry, index): FloorLabel => {
    const { u, v } = project(entry.x, floorItemTop(entry), floorMachineZ(entry));
    return {
      id: entry.id,
      width: 90 + ((index * 37) % 80),
      height: 26,
      lift: 16,
      anchor: {
        x: width / 2 + (u - fit.u) * fit.scale,
        y: height / 2 - (v - fit.v) * fit.scale + 18,
      },
    };
  });
  return { canvas: { width, height }, labels };
}

describe("planFleetFloor", () => {
  it("keeps every machine, resident and socket of the back out from behind the app", () => {
    const hidden = range(18).flatMap((count) =>
      back(plan(fleet(count + 1, 2))).flatMap((entry) => {
        const resident = floorResidentSpot(entry);
        const socket = entry.lane!.path.at(-1)!;
        const machine: Box = [entry.x, 0, floorMachineZ(entry), 2.3, floorItemTop(entry), 0.95];
        const parts = {
          machine: covered(machine, appHead) > 0.05,
          resident: covered([resident.x, 0.05, resident.z, 1.1, 1.1, 0.4], appHead) > 0.02,
          socket: covered([socket[0], 0.02, socket[1], 0.42, 0.2, 0.2], appHead) > 0.02,
        };
        return Object.values(parts).includes(true) ? [{ count, id: entry.id, ...parts }] : [];
      }),
    );
    expect(hidden).toEqual([]);
  });

  it("stands computers in front, everything else behind, and nothing on top of anything", () => {
    const floor = plan(fleet(12, 6));
    expect(new Set(back(floor).map((entry) => entry.model))).toEqual(new Set(["server", "cloud"]));
    expect(floor.items.filter((entry) => entry.row === "front")).toHaveLength(6);
    const spots = floor.items.map((entry) => ({
      x: entry.x,
      y: entry.z,
      width: 3.3,
      height: 2.75,
    }));
    expect(spots.some((a, index) => spots.slice(index + 1).some((b) => overlaps(a, b)))).toBe(
      false,
    );
  });

  it("runs no two lanes across each other or under a pad on their way", () => {
    const floor = plan(fleet(13, 7));
    const lanes = floor.items.flatMap((entry) =>
      entry.lane === null ? [] : [{ id: entry.id, path: entry.lane.path }],
    );
    const pieces = lanes.flatMap(({ id: owner, path }) =>
      path.slice(1).map((to, index) => {
        const from = path[index]!;
        return {
          owner,
          x: Math.min(from[0], to[0]) - 0.01,
          y: Math.min(from[1], to[1]) - 0.01,
          width: Math.abs(from[0] - to[0]) + 0.02,
          height: Math.abs(from[1] - to[1]) + 0.02,
        };
      }),
    );
    const crossings = pieces.flatMap((a, index) =>
      pieces.slice(index + 1).filter((b) => a.owner !== b.owner && overlaps(a, b)),
    );
    const underPads = pieces.flatMap((piece) =>
      floor.items
        .filter((entry) => entry.id !== piece.owner && entry.model !== "app")
        .filter((entry) =>
          overlaps(piece, { x: entry.x - 1.5, y: entry.z - 1.15, width: 3, height: 2.3 }),
        ),
    );
    expect({ crossings, underPads }).toEqual({ crossings: [], underPads: [] });
  });

  it("moves nothing when only the state of a machine or a link changes", () => {
    const at = (phase: FleetEnvironmentInput["phase"], status: PeerLinkSummary["status"]) => {
      const floor = plan([
        environment("a", [link("b", { status })]),
        environment("b", [], { phase }),
      ]);
      return {
        spots: floor.items.map(({ id: itemId, x, z }) => ({ itemId, x, z })),
        cables: floor.cables.map(({ start, end }) => ({ start, end })),
        bounds: floor.bounds,
      };
    };
    expect(at("offline", "unreachable")).toEqual(at("connected", "reachable"));
  });

  it("shows how this app reaches a machine, and who minds it", () => {
    const floor = plan([
      environment("on"),
      environment("dialling", [], { phase: "connecting", activeRouteId: null }),
      environment("dropped", [], { phase: "reconnecting", activeRouteId: null }),
      environment("gone", [], { phase: "offline", activeRouteId: null }),
      environment("off", [link("other")], { enabled: false }),
    ]);
    const seen = Object.fromEntries(
      floor.items.map((entry) => [
        entry.id,
        [entry.powered, entry.resident?.face ?? null, entry.lane?.state ?? null],
      ]),
    );
    expect(seen).toEqual({
      client: [true, null, null],
      [node("on")]: [true, "awake", "live"],
      [node("dialling")]: [false, "waiting", "trying"],
      [node("dropped")]: [false, "waiting", "down"],
      [node("gone")]: [false, "asleep", "down"],
      [node("off")]: [false, "asleep", null],
      [node("other")]: [true, null, null],
    });
  });

  it("gives machines the same looks in any order, no two alike, and shares colours last", () => {
    const looks = (machines: ReadonlyArray<FleetEnvironmentInput>) =>
      plan(machines)
        .items.flatMap(({ id: itemId, resident }) =>
          resident === null ? [] : [{ itemId, look: `${resident.shape} ${resident.tint}` }],
        )
        .toSorted((left, right) => (left.itemId < right.itemId ? -1 : 1));
    const twelve = looks(fleet(6, 6));
    expect(looks(fleet(6, 6).toReversed())).toEqual(twelve);
    expect(new Set(twelve.map(({ look }) => look)).size).toBe(12);
    const five = looks(fleet(2, 3)).map(({ look }) => look.split(" ")[1]);
    expect(new Set(five).size).toBe(5);
  });

  it("swings cables clear of this app's face", () => {
    const crossed = [
      [2, 2],
      [3, 3],
      [5, 5],
      [9, 9],
    ].flatMap(([servers = 0, laptops = 0]) => {
      const machines = fleet(servers, laptops);
      const linked = machines.map((machine, index) =>
        index < servers
          ? machine
          : {
              ...machine,
              outgoing: {
                state: "loaded" as const,
                links: range(servers).map((server) => link(`server-${server}`)),
              },
            },
      );
      const project = floorProjection(FLOOR_CAMERA.azimuth);
      const { width, depth, bottom, top } = FLOOR_APP_HEAD;
      const [low, high, side] = [
        project(0, bottom, depth / 2),
        project(0, top, depth / 2),
        project(width / 2, bottom, depth / 2),
      ];
      return plan(linked).cables.filter((cable) => {
        const [a, b, c, d] = floorCableCurve(cable);
        return range(101).some((step) => {
          const t = step / 100;
          const at = ([0, 1, 2] as const).map(
            (axis) =>
              a[axis] * (1 - t) ** 3 +
              3 * b[axis] * t * (1 - t) ** 2 +
              3 * c[axis] * t ** 2 * (1 - t) +
              d[axis] * t ** 3,
          );
          const { u, v } = project(at[0]!, at[1]!, at[2]!);
          const height = v - ((u - low.u) * (side.v - low.v)) / (side.u - low.u);
          return Math.abs(u - low.u) < side.u - low.u && height > low.v && height < high.v;
        });
      });
    });
    expect(crossed.map((cable) => cable.id)).toEqual([]);
  });

  it("draws a pair linked both ways as one cable at the worse health", () => {
    const floor = plan([
      environment("a", [link("b"), link("c")]),
      environment("b", [link("a", { status: "unreachable" })]),
      environment("c", [link("a", { access: "read-only" })]),
    ]);
    const [a, b, c] = [node("a"), node("b"), node("c")];
    const cables = floor.cables.map(({ start: _start, end: _end, bend: _bend, ...cable }) => cable);
    expect(cables).toEqual([
      {
        id: `link:${a}>${b}`,
        edgeIds: [`link:${a}>${b}`, `link:${b}>${a}`],
        from: a,
        to: b,
        twoWay: true,
        readOnly: false,
        health: "down",
      },
      // Different access each way says two things, so it takes two cables.
      {
        id: `link:${a}>${c}`,
        edgeIds: [`link:${a}>${c}`],
        from: a,
        to: c,
        twoWay: false,
        readOnly: false,
        health: "ok",
      },
      {
        id: `link:${c}>${a}`,
        edgeIds: [`link:${c}>${a}`],
        from: c,
        to: a,
        twoWay: false,
        readOnly: true,
        health: "ok",
      },
    ]);
  });

  it("joins the links into a folded group, and gives each its own once the group is open", () => {
    const links = range(30).map((index) =>
      link(`vm-${index}`, index === 3 ? { status: "unreachable" } : {}),
    );
    const folded = plan([environment("host", links)]);
    const stack = folded.stacks[0]!;
    expect(folded.cables).toMatchObject([{ from: node("host"), to: stack.id, health: "down" }]);
    expect(folded.cables[0]!.edgeIds).toHaveLength(30);
    expect(item(folded, stack.id)).toMatchObject({ model: "crates", count: 30 });

    const open = plan([environment("host", links)], new Set([stack.id]));
    expect(item(open, stack.id)).toMatchObject({ model: "crates", count: 30 });
    expect(item(open, fleetMoreNodeId(stack.id))).toMatchObject({ model: "crates", count: 6 });
    expect(open.cables).toHaveLength(25);
    expect(open.cables.filter((cable) => cable.health === "down")).toHaveLength(1);
  });
});

describe("lightFloor", () => {
  const [hub, spoke] = [node("hub"), node("spoke-1")];
  const star = (spokes: number) =>
    plan([
      environment(
        "hub",
        range(spokes).map((index) =>
          link(`spoke-${index}`, index === 0 ? { status: "unreachable" } : {}),
        ),
      ),
      ...range(spokes).map((index) =>
        environment(`spoke-${index}`, index === 1 ? [link("spoke-2")] : []),
      ),
    ]);
  const tones = (floor: FloorPlan, focus: Parameters<typeof lightFloor>[1]) => {
    const { cables } = lightFloor(floor, focus);
    return (from: string, to: string) => cables.get(`link:${node(from)}>${node(to)}`);
  };

  it("gives a machine's own cables a direction and quiets the rest", () => {
    const tone = tones(star(4), { selection: { kind: "node", id: spoke }, pointed: null });
    expect([tone("spoke-1", "spoke-2"), tone("hub", "spoke-1"), tone("hub", "spoke-3")]).toEqual([
      "out",
      "in",
      "quiet",
    ]);
  });

  it("follows the pointer for cables, and the selection for everything else", () => {
    const light = lightFloor(star(4), {
      selection: { kind: "node", id: spoke },
      pointed: { kind: "node", id: hub },
    });
    expect(light.cables.get(`link:${hub}>${spoke}`)).toBe("out");
    expect(light).toMatchObject({ ring: spoke, lanes: new Set([spoke]), pair: null });
  });

  it("hides what a crowded floor is not asked about, but never a link in trouble", () => {
    const floor = star(14);
    const rest = tones(floor, { selection: null, pointed: null });
    expect([rest("hub", "spoke-0"), rest("hub", "spoke-3")]).toEqual(["plain", "hidden"]);
    const home = tones(floor, { selection: null, pointed: null, home: spoke });
    expect([home("hub", "spoke-1"), home("hub", "spoke-3")]).toEqual(["plain", "hidden"]);
    const near = tones(floor, { selection: { kind: "node", id: spoke }, pointed: null });
    expect([near("hub", "spoke-0"), near("hub", "spoke-1"), near("hub", "spoke-3")]).toEqual([
      "quiet",
      "in",
      "hidden",
    ]);
  });

  it("turns the two ends of a selected link to each other, and lights every lane for the app", () => {
    const floor = star(4);
    const edge = lightFloor(floor, {
      selection: { kind: "edge", id: `link:${hub}>${spoke}` },
      pointed: null,
    });
    expect(edge).toMatchObject({ pair: [hub, spoke], ring: null, lanes: new Set() });
    expect([...edge.cables.values()].filter((tone) => tone === "plain")).toHaveLength(1);
    const app = lightFloor(floor, { selection: { kind: "node", id: "client" }, pointed: null });
    expect(app.lanes.size).toBe(5);
  });
});

describe("placeFloorLabels", () => {
  it.each([
    { machines: 6, width: 760 },
    { machines: 6, width: 1240 },
    { machines: 18, width: 760 },
    { machines: 18, width: 1240 },
  ])("keeps $machines machines' labels apart and inside at $width wide", ({ machines, width }) => {
    const { canvas, labels } = labelsAt(plan(fleet(machines / 2, machines / 2)), width);
    const placed = [...placeFloorLabels(labels, canvas, new Map()).values()];
    expect(placed).toHaveLength(machines + 1);
    expect(placed.some((a, index) => placed.slice(index + 1).some((b) => overlaps(a, b)))).toBe(
      false,
    );
    expect(
      placed.every(
        (rect) =>
          rect.x >= 0 &&
          rect.y >= 0 &&
          rect.x + rect.width <= canvas.width &&
          rect.y + rect.height <= canvas.height,
      ),
    ).toBe(true);
  });

  it("leaves a face uncovered where the label fits beside it", () => {
    const label = { id: "a", width: 100, height: 26, lift: 16, anchor: { x: 400, y: 300 } };
    const face = { x: 370, y: 240, width: 60, height: 40 };
    const canvas = { width: 800, height: 600 };
    const at = placeFloorLabels([label], canvas, new Map(), [face]).get("a");
    expect(at === undefined || overlaps(at, face)).toBe(false);
  });

  it("holds a label where it was beside its anchor while that is still free", () => {
    const label = (anchorX: number): FloorLabel => ({
      id: "a",
      width: 100,
      height: 26,
      lift: 16,
      anchor: { x: anchorX, y: 300 },
    });
    const canvas = { width: 800, height: 600 };
    const kept = new Map([["a", { x: -20, y: -90 }]]);
    expect(placeFloorLabels([label(400)], canvas, kept).get("a")).toMatchObject({ x: 380, y: 210 });
    expect(placeFloorLabels([label(410)], canvas, kept).get("a")).toMatchObject({ x: 390, y: 210 });
  });
});

describe("floorCanvasHeight", () => {
  it("grows with the floor between its limits", () => {
    const [one, six, many] = [fleet(0, 1), fleet(3, 3), fleet(12, 6)].map((machines) =>
      floorCanvasHeight(plan(machines), 1240),
    );
    expect(one).toBeLessThan(520);
    expect(six).toBeGreaterThan(560);
    expect(six).toBeLessThan(680);
    expect(many).toBe(760);
    expect(floorCanvasHeight(plan(fleet(3, 3)), 320)).toBe(360);
  });
});
