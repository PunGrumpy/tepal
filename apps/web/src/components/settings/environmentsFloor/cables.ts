import {
  type FloorCable,
  floorCableCurve,
  type FloorCableTone,
  type FloorPlan,
} from "@t3tools/client-runtime/environments-floor";
import {
  type BufferGeometry,
  ConeGeometry,
  CubicBezierCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  Quaternion,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { indexed, type Kit } from "./kit";
import type { FloorMaterials } from "./materials";
import type { FloorColour, FloorPalette } from "./palette";

const UP = new Vector3(0, 1, 0);

function cableCurve(cable: FloorCable) {
  const [from, up, down, to] = floorCableCurve(cable);
  return new CubicBezierCurve3(
    new Vector3(...from),
    new Vector3(...up),
    new Vector3(...down),
    new Vector3(...to),
  );
}

/** A cable with its arrows: whole while the link answers, in pieces while it does not. */
function cableGeometry(cable: FloorCable, curve: CubicBezierCurve3, thin: boolean): BufferGeometry {
  const radius = (thin ? 0.032 : 0.055) * (cable.readOnly ? 0.5 : 1);
  const head = (thin ? 0.55 : 1) * (cable.readOnly ? 0.75 : 1);
  const along = (geometry: BufferGeometry, at: number, direction = 1) => {
    const point = curve.getPointAt(at);
    const heading = curve.getTangentAt(at).multiplyScalar(direction);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, heading));
    return geometry.translate(point.x, point.y, point.z);
  };
  const line = () => {
    if (cable.health !== "down") return [new TubeGeometry(curve, 48, radius, 8)];
    const span = curve.v0.distanceTo(curve.v3);
    const count = Math.max(4, Math.round(span * 2.6));
    const dash = (curve.getLength() / count) * 0.6;
    return Array.from({ length: count }, (_, index) =>
      along(new CylinderGeometry(radius, radius, dash, 8), (index + 0.5) / count),
    );
  };
  const arrows = (cable.twoWay ? ([1, -1] as const) : ([1] as const)).map((direction) =>
    along(new ConeGeometry(0.16 * head, 0.46 * head, 14), direction === 1 ? 0.68 : 0.32, direction),
  );
  const pieces = [...line(), ...arrows].map((piece) => {
    piece.deleteAttribute("uv");
    return indexed(piece);
  });
  return mergeGeometries(pieces, false);
}

const healthColour = { ok: "cable", expiring: "warn", down: "bad" } as const;
const collarColour = { ok: "led", expiring: "warn", down: "bad" } as const;

function toneColour(tone: FloorCableTone, health: FloorCable["health"]): FloorColour {
  if (tone === "out" || tone === "in") return tone;
  return tone === "quiet" ? "idle" : healthColour[health];
}

export interface FloorCables {
  readonly group: Group;
  readonly light: (tones: ReadonlyMap<string, FloorCableTone>) => void;
  /** The top of each cable, where its label points. */
  readonly tops: ReadonlyMap<string, Vector3>;
  /** Points along each cable that is drawn. */
  readonly drawn: () => ReadonlyArray<{ readonly id: string; readonly points: Vector3[] }>;
  readonly dispose: () => void;
}

export function createCables(
  plan: FloorPlan,
  palette: FloorPalette,
  materials: FloorMaterials,
): FloorCables {
  const group = new Group();
  const material = (colour: FloorColour) => materials.flat(colour, palette.of(colour));
  const cables = plan.cables.map((cable) => {
    const curve = cableCurve(cable);
    const shapes = new Map<boolean, BufferGeometry>();
    const shape = (thin: boolean) => {
      let made = shapes.get(thin);
      if (made === undefined) {
        made = cableGeometry(cable, curve, thin);
        shapes.set(thin, made);
      }
      return made;
    };
    const mesh = new Mesh(undefined, material("cable"));
    mesh.visible = false;
    group.add(mesh);
    return { cable, curve, shapes, shape, mesh, points: curve.getSpacedPoints(24) };
  });
  return {
    group,
    tops: new Map(cables.map(({ cable, curve }) => [cable.id, curve.getPointAt(0.5)])),
    light: (tones) => {
      for (const { cable, shape, mesh } of cables) {
        const tone = tones.get(cable.id) ?? "plain";
        mesh.visible = tone !== "hidden";
        if (tone === "hidden") continue;
        mesh.geometry = shape(tone === "quiet");
        mesh.material = material(toneColour(tone, cable.health));
        mesh.castShadow = tone !== "quiet";
      }
    },
    drawn: () =>
      cables
        .filter(({ mesh }) => mesh.visible)
        .map(({ cable, points }) => ({
          id: cable.id,
          points,
        })),
    dispose: () => {
      for (const { shapes } of cables) for (const shape of shapes.values()) shape.dispose();
    },
  };
}

/** A post at each end of every cable, its collar in the colour of the link's health. */
export function placePosts(kit: Kit, plan: FloorPlan): void {
  for (const { start, end, health } of plan.cables) {
    for (const [x, z] of [start, end]) {
      kit.cylinder(0.085, 0.62, "wallAlt", [x, 0, z], { sides: 12 });
      kit.cylinder(0.12, 0.12, "dark", [x, 0.6, z], { sides: 14 });
      kit.cylinder(0.1, 0.05, collarColour[health], [x, 0.72, z], { sides: 14 });
    }
  }
}
