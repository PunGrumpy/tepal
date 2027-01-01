import type { FloorLane, FloorPlan } from "@t3tools/client-runtime/environments-floor";
import {
  type BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Mesh,
  Shape,
  TorusGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { Kit } from "./kit";
import type { FloorMaterials } from "./materials";
import type { FloorColour, FloorPalette } from "./palette";

/** Half the width of the widest lane, so two side by side stay apart. */
const LANE_SIZE = 0.245;

interface LanePattern {
  /** Lines along the lane, each this far aside, as a share of `LANE_SIZE`. */
  readonly rails: ReadonlyArray<number>;
  readonly width: number;
  readonly marks?: {
    readonly every: number;
    readonly draw: (kit: Kit, colour: FloorColour) => void;
  };
}

const CHEVRON: ReadonlyArray<readonly [x: number, y: number]> = [
  [-0.5, -0.62],
  [-0.12, -0.62],
  [0.42, 0],
  [-0.12, 0.62],
  [-0.5, 0.62],
  [0.04, 0],
];

/** One look for each kind of route. Its state is the colour and the gaps, never the pattern. */
const PATTERNS: Record<FloorLane["kind"], LanePattern> = {
  loopback: { rails: [0], width: 0.17 },
  lan: { rails: [0], width: 0.07 },
  tailnet: {
    rails: [0],
    width: 0.045,
    marks: {
      every: 0.3,
      draw: (kit, colour) => kit.cylinder(0.42 * LANE_SIZE, 0.05, colour, [0, 0.005, 0]),
    },
  },
  vpn: {
    rails: [0],
    width: 0.045,
    marks: {
      every: 0.5,
      draw: (kit, colour) =>
        kit.box([0.36, 0.1, 0.8 * LANE_SIZE], colour, [0, 0, 0], { round: 0.035 }),
    },
  },
  public: { rails: [-0.32, 0.32], width: 0.05 },
  ssh: {
    rails: [],
    width: 0,
    marks: {
      every: 0.2,
      draw: (kit, colour) => {
        const shape = new Shape();
        CHEVRON.forEach(([x, y], index) => (index ? shape.lineTo(x, y) : shape.moveTo(x, y)));
        const chevron = new ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
        chevron.rotateX(-Math.PI / 2).scale(0.8 * LANE_SIZE, 0.16, 0.8 * LANE_SIZE);
        kit.add(chevron, colour, [0, 0.01, 0]);
      },
    },
  },
  relay: {
    rails: [0],
    width: 0.05,
    marks: {
      every: 0.34,
      draw: (kit, colour) =>
        kit.add(new TorusGeometry(0.5 * LANE_SIZE, 0.026, 8, 20, Math.PI), colour, [0, 0, 0], {
          rotate: [0, Math.PI / 2, 0],
        }),
    },
  },
};

function drawLane(kit: Kit, { kind, state, path }: FloorLane, colour: FloorColour) {
  const { rails, width, marks } = PATTERNS[kind];
  const whole = state === "live";
  const pieces = path.slice(1).map(([bx, bz], index) => {
    const [ax, az] = path[index]!;
    return { ax, az, dx: bx - ax, dz: bz - az, length: Math.hypot(bx - ax, bz - az) };
  });
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  let run = 0;
  for (const { ax, az, dx, dz, length } of pieces) {
    if (length < 0.02) continue;
    const along = kit.at(ax, 0.03, az, 0, Math.atan2(-dz, dx));
    for (const aside of rails) {
      const dashes = whole ? 1 : Math.max(1, Math.round(length / 0.34));
      const dash = whole ? length + width : (length / dashes) * 0.55;
      for (let index = 0; index < dashes; index += 1) {
        const x = (length * (index + 0.5)) / dashes;
        along.box([dash, 0.03, width], colour, [x, 0, aside * LANE_SIZE]);
      }
    }
    if (marks !== undefined) {
      // Counted along the whole lane, so marks keep their step round a corner.
      const end = Math.min(run + length, total - 0.05);
      for (let step = Math.ceil((run + 0.12) / marks.every); step * marks.every < end; step += 1) {
        const at = step * marks.every - run;
        if (at < 0.1 || at > length - 0.1 || (!whole && step % 3 === 0)) continue;
        marks.draw(along.at(at, 0, 0), colour);
      }
    }
    run += length;
  }
}

const laneColour = (state: FloorLane["state"], lit: boolean): FloorColour =>
  state === "trying" ? "warn" : state === "live" && lit ? "line" : "idle";

export interface FloorLanes {
  readonly mesh: Mesh;
  readonly light: (lit: ReadonlySet<string>) => void;
  readonly dispose: () => void;
}

/** The pieces of each lane drawn last, so that a machine that changes redraws only its own. */
export type LanePieces = Map<string, BufferGeometry>;

/** Every lane in one mesh. Lighting one repaints its own corners. */
export function createLanes(
  plan: FloorPlan,
  palette: FloorPalette,
  materials: FloorMaterials,
  drawn: LanePieces,
): FloorLanes {
  const before = new Map(drawn);
  drawn.clear();
  let first = 0;
  const pieces: BufferGeometry[] = [];
  const spans = plan.items.flatMap(({ id, lane }) => {
    if (lane === null) return [];
    const key = JSON.stringify(lane);
    let geometry = before.get(key);
    if (geometry === undefined) {
      const kit = new Kit(palette);
      drawLane(kit, lane, laneColour(lane.state, true));
      geometry = kit.merge().get("glow");
    }
    if (geometry === undefined) return [];
    drawn.set(key, geometry);
    const span = { id, state: lane.state, first, count: geometry.getAttribute("position").count };
    first += span.count;
    pieces.push(geometry);
    return [{ ...span, lit: true }];
  });
  const geometry = pieces.length === 0 ? new BufferGeometry() : mergeGeometries(pieces, false);
  const mesh = new Mesh(geometry, materials.layers.glow);
  mesh.visible = pieces.length > 0;
  return {
    mesh,
    light: (lit) => {
      for (const span of spans) {
        if (span.lit === lit.has(span.id)) continue;
        span.lit = !span.lit;
        const colour = palette.of(laneColour(span.state, span.lit));
        const colours = geometry.getAttribute("color") as BufferAttribute;
        for (let index = span.first; index < span.first + span.count; index += 1) {
          colours.setXYZ(index, colour.r, colour.g, colour.b);
        }
        colours.needsUpdate = true;
      }
    },
    dispose: () => geometry.dispose(),
  };
}

/** The box each lane ends in. Its lamp is on top as well, for the ones seen from behind. */
export function placeSockets(kit: Kit, plan: FloorPlan): void {
  for (const { row, powered, lane } of plan.items) {
    if (lane === null) continue;
    const [x, z] = lane.path.at(-1)!;
    const lamp = powered ? "led" : lane.state === "trying" ? "warn" : "bad";
    const front = row === "back" ? 0.1 : -0.1;
    kit.power(powered).box([0.42, 0.2, 0.2], "metal", [x, 0.02, z], { round: 0.03 });
    kit.box([0.24, 0.07, 0.05], lamp, [x, 0.1, z + front]);
    if (row === "front") kit.box([0.24, 0.02, 0.08], lamp, [x, 0.21, z]);
  }
}
