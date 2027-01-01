import {
  type FloorPlan,
  type FloorResident,
  floorResidentSpot,
} from "@t3tools/client-runtime/environments-floor";
import type { FleetPoint } from "@t3tools/client-runtime/environments-map";
import {
  type BufferGeometry,
  Color,
  ExtrudeGeometry,
  Group,
  Mesh,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { BODY_LIFT, BODY_UNIT, bodyForm, eyePair } from "./bodies";
import type { Kit } from "./kit";
import type { FloorMaterials } from "./materials";
import type { FloorPalette } from "./palette";

/** Residents face the middle of the front, a little to the camera's side. */
const FACING = 0.38;

interface Pose {
  lift: number;
  squash: number;
  turn: number;
  roll: number;
  eyeX: number;
  eyeY: number;
  lid: number;
}

const wave = (t: number) => Math.sin(t * Math.PI);
const between = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));

function hop(t: number, pose: Pose) {
  const air = between(t, 0.18, 0.74);
  if (t < 0.18) pose.squash = 1 - (0.16 * t) / 0.18;
  else if (t < 0.74) {
    pose.lift = 4 * air * (1 - air) * 0.55;
    pose.squash = 1 + 0.12 * Math.cos(air * Math.PI) ** 2;
  } else {
    const land = between(t, 0.74, 1);
    pose.squash = 1 - 0.18 * wave(land) * (1 - land * 0.4);
  }
}

/** Every act is a short run with an end, so nothing is drawn between two of them. */
const ACTS = {
  hop: { ms: 620, pose: hop },
  spin: {
    ms: 820,
    pose: (t: number, pose: Pose) => {
      hop(t, pose);
      pose.lift *= 1.25;
      pose.turn = (1 - (1 - between(t, 0.18, 0.74)) ** 3) * Math.PI * 2;
    },
  },
  boing: {
    ms: 760,
    pose: (t: number, pose: Pose) => {
      pose.squash = 1 - 0.13 * Math.sin(t * Math.PI * 4) * (1 - t) ** 1.6;
    },
  },
  wobble: {
    ms: 1100,
    pose: (t: number, pose: Pose) => {
      const share = wave(t);
      pose.roll = Math.sin(t * Math.PI * 6) * 0.15 * share;
      pose.lift = Math.abs(Math.sin(t * Math.PI * 6)) * 0.09 * share;
      pose.eyeX = Math.sin(t * Math.PI * 4) * 2.6 * share;
    },
  },
  blink: {
    ms: 280,
    pose: (t: number, pose: Pose) => {
      pose.lid = 1 - 0.88 * wave(t);
    },
  },
  snore: {
    ms: 900,
    pose: (t: number, pose: Pose) => {
      pose.squash = 1 + 0.05 * wave(t);
    },
  },
};
type ActName = keyof typeof ACTS;

/** What someone is in the middle of. It outlives a rebuild of the floor, so a change cuts nothing. */
export interface FloorLife {
  eyeX: number;
  eyeY: number;
  act: { readonly name: ActName; readonly at: number } | null;
  /** A glance aside, until a moment. */
  glance: { readonly x: number; readonly y: number; readonly until: number } | null;
}

interface Actor {
  readonly id: string;
  readonly face: FloorResident["face"];
  readonly isApp: boolean;
  /** Moves with feet and all. */
  readonly stand: Group;
  /** Squashes and leans over the feet. */
  readonly body: Group;
  readonly layEyes: (x: number, y: number, lid: number) => void;
  readonly reach: number;
  /** Where the eyes go when nothing draws them, in icon units aside. */
  readonly idleLook: readonly [x: number, y: number];
  readonly home: { readonly y: number; readonly turn: number };
  readonly rest: { readonly squash: number; readonly roll: number };
  readonly eyeHeight: number;
  readonly life: FloorLife;
}

const HEAD = 2.35;
const HEAD_DEPTH = 1.35;
const ICON = HEAD / 20;

function roundedShape(width: number, height: number, radius: number): Shape {
  const [x, y] = [width / 2, height / 2];
  return new Shape()
    .moveTo(-x + radius, -y)
    .lineTo(x - radius, -y)
    .quadraticCurveTo(x, -y, x, -y + radius)
    .lineTo(x, y - radius)
    .quadraticCurveTo(x, y, x - radius, y)
    .lineTo(-x + radius, y)
    .quadraticCurveTo(-x, y, -x, y - radius)
    .lineTo(-x, -y + radius)
    .quadraticCurveTo(-x, -y, -x + radius, -y);
}

let head: BufferGeometry | undefined;

export function releaseHead(): void {
  head?.dispose();
}

/** The app icon as a solid head. */
function headGeometry(): BufferGeometry {
  if (head !== undefined) return head;
  const bevel = 1.5 * ICON;
  const outline = roundedShape(20 * ICON - 2 * bevel, 18 * ICON - 2 * bevel, 5.4 * ICON);
  const block = new ExtrudeGeometry(outline, {
    depth: HEAD_DEPTH - 2 * bevel,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 10,
    curveSegments: 20,
  });
  head = toCreasedNormals(block, 0.5).translate(0, 0, bevel - HEAD_DEPTH / 2);
  return head;
}

function sleepMark(width: number): ShapeGeometry {
  const [height, stroke] = [width * 1.12, width * 0.24];
  const shape = new Shape()
    .moveTo(0, height)
    .lineTo(width, height)
    .lineTo(width, height - stroke)
    .lineTo(stroke * 1.35, stroke)
    .lineTo(width, stroke)
    .lineTo(width, 0)
    .lineTo(0, 0)
    .lineTo(0, stroke)
    .lineTo(width - stroke * 1.35, height - stroke)
    .lineTo(0, height - stroke);
  return new ShapeGeometry(shape);
}

/** Two letters over everyone asleep. They never move, so they are part of the floor. */
export function placeSleepMarks(kit: Kit, plan: FloorPlan): void {
  for (const item of plan.items) {
    if (item.resident?.face !== "asleep") continue;
    const spot = floorResidentSpot(item);
    const at = kit.at(spot.x, 0, spot.z, 0, FACING);
    // On the side they lean away from.
    const left = spot.side === -1;
    at.add(sleepMark(0.17), "line", [left ? -0.61 : 0.44, 1.1, 0.2], { rotate: [0, 0, -0.14] });
    at.add(sleepMark(0.25), "line", [left ? -0.87 : 0.62, 1.36, 0.2], { rotate: [0, 0, -0.14] });
  }
}

export interface FloorGaze {
  readonly pointer: FleetPoint | null;
  readonly pair: readonly [string, string] | null;
  /** Nothing moves by itself: the user asked for less motion, or the machine draws too slowly. */
  readonly calm: boolean;
  /** How far the last drag still swings everyone. */
  readonly sway: number;
  readonly toCanvas: (point: Vector3) => FleetPoint;
}

export interface FloorResidents {
  readonly group: Group;
  readonly start: (id: string, act: "poke" | "cheer", now: number) => void;
  /** One small act by someone free. */
  readonly fidget: (now: number) => void;
  readonly step: (
    now: number,
    seconds: number,
    gaze: FloorGaze,
  ) => { readonly moving: boolean; readonly shadows: boolean; readonly wakeAt: number | null };
  readonly dispose: () => void;
}

const pick = <T>(from: ReadonlyArray<T>) => from[Math.floor(Math.random() * from.length)];
const scratch = new Vector3();

export function createResidents(
  plan: FloorPlan,
  palette: FloorPalette,
  materials: FloorMaterials,
  lives: Map<string, FloorLife>,
): FloorResidents {
  const group = new Group();
  const owned: BufferGeometry[] = [];
  const own = (geometry: BufferGeometry) => {
    owned.push(geometry);
    return geometry;
  };
  const lifeOf = (id: string) => {
    let life = lives.get(id);
    if (life === undefined) {
      life = { eyeX: 0, eyeY: 0, act: null, glance: null };
      lives.set(id, life);
    }
    return life;
  };

  const makeApp = (id: string, x: number, z: number): Actor => {
    const stand = new Group();
    stand.position.set(x, 0.3, z);
    const body = new Group();
    stand.add(body);
    const shell = new Mesh(headGeometry(), materials.lit("shell", palette.of("shell")));
    shell.castShadow = true;
    const face = new Mesh(
      own(new ShapeGeometry(roundedShape(16.6 * ICON, 14.6 * ICON, 4.4 * ICON), 10)),
      materials.flat("face", palette.of("face")),
    );
    const eyes = new Mesh(own(eyePair("open")), materials.eyes("app", palette.of("eye")));
    const middle = HEAD * 0.45;
    shell.position.y = middle;
    face.position.set(0, middle, HEAD_DEPTH / 2 + 0.004);
    body.add(shell, face, eyes);
    return {
      id,
      face: "awake",
      isApp: true,
      stand,
      body,
      layEyes: (ex, ey, lid) => {
        eyes.position.set(ex * ICON, middle + ey * ICON, HEAD_DEPTH / 2 + 0.012);
        eyes.rotation.z = -ex * 0.035;
        eyes.scale.set(
          ICON * (1 - Math.abs(ex) * 0.035),
          ICON * lid * (1 - Math.abs(ey) * 0.03),
          1,
        );
      },
      reach: 0.8,
      idleLook: [0, 0],
      home: { y: 0.3, turn: 0 },
      rest: { squash: 1, roll: 0 },
      eyeHeight: middle,
      life: lifeOf(id),
    };
  };

  const makeResident = (
    id: string,
    { shape, tint, face }: FloorResident,
    spot: ReturnType<typeof floorResidentSpot>,
  ): Actor => {
    const asleep = face === "asleep";
    const form = bodyForm(shape);
    const stand = new Group();
    stand.position.set(spot.x, 0, spot.z);
    stand.rotation.y = FACING;
    const body = new Group();
    body.position.y = BODY_LIFT;
    stand.add(body);
    const skin = new Mesh(
      form.geometry,
      asleep
        ? materials.body(`${tint} asleep`, palette.asleep(tint), 0)
        : materials.body(tint, palette.of(tint), 0.2),
    );
    skin.castShadow = true;
    const eyes = new Mesh(
      own(eyePair(asleep ? "shut" : "open")),
      asleep
        ? materials.eyes("shut", palette.of("eye").lerp(palette.of("face"), 0.5))
        : materials.eyes("open", new Color("#ffffff")),
    );
    // The eyes are laid anew as they move, so their first outline says nothing of where they are.
    eyes.frustumCulled = false;
    body.add(skin, eyes);
    let laid = "";
    return {
      id,
      face,
      isApp: false,
      stand,
      body,
      layEyes: (ex, ey, lid) => {
        const next = `${ex.toFixed(2)} ${ey.toFixed(2)} ${lid.toFixed(2)}`;
        if (next === laid) return;
        laid = next;
        form.layEyes(eyes.geometry, ex, ey, lid);
      },
      reach: form.reach,
      // One who waits leans back and looks up at the machine that does not answer yet.
      idleLook: face === "waiting" ? [spot.side * -3.6 * form.reach, 2.8 * form.reach] : [0, 0],
      home: { y: 0, turn: FACING },
      rest: {
        squash: asleep ? 0.93 : 1,
        roll: spot.side * { asleep: 0.2, waiting: -0.16, awake: 0 }[face],
      },
      eyeHeight: 9 * BODY_UNIT,
      life: lifeOf(id),
    };
  };

  const actors = plan.items.flatMap((item) => {
    if (item.model === "app") return [makeApp(item.id, item.x, item.z)];
    if (item.resident === null) return [];
    return [makeResident(item.id, item.resident, floorResidentSpot(item))];
  });
  const byId = new Map(actors.map((actor) => [actor.id, actor]));
  for (const actor of actors) group.add(actor.stand);
  for (const id of lives.keys()) if (!byId.has(id)) lives.delete(id);

  const begin = (actor: Actor, name: ActName, at: number) => {
    actor.life.act = { name, at };
  };
  const eyesOf = (actor: Actor) =>
    scratch.copy(actor.stand.position).setY(actor.home.y + actor.eyeHeight);

  /** Where someone looks, in icon units aside: at the other end of a link, or at the pointer. */
  const lookOf = (actor: Actor, now: number, gaze: FloorGaze): readonly [number, number] => {
    if (actor.face === "asleep") return [0, 0];
    const { pair } = gaze;
    const mateId = pair?.[0] === actor.id ? pair[1] : pair?.[1] === actor.id ? pair[0] : null;
    const mate = mateId === null ? undefined : byId.get(mateId);
    const to = mate !== undefined ? gaze.toCanvas(eyesOf(mate)) : gaze.calm ? null : gaze.pointer;
    if (to !== null) {
      const from = gaze.toCanvas(eyesOf(actor));
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const distance = Math.hypot(dx, dy) || 1;
      const pull = Math.min(1, distance / 90) * actor.reach;
      // The eyes sit right of the middle, so there is more room to their left.
      return [
        (dx / distance) * pull * 3.7 - (dx < 0 ? 1.1 * pull : 0),
        (-dy / distance) * pull * 3,
      ];
    }
    const { glance } = actor.life;
    if (glance !== null && now < glance.until) {
      return [glance.x * actor.reach, glance.y * actor.reach];
    }
    actor.life.glance = null;
    return actor.idleLook;
  };

  return {
    group,
    start: (id, act, now) => {
      const first = byId.get(id);
      if (first === undefined) return;
      if (act === "poke") {
        const name = Math.random() < 0.35 ? "spin" : "hop";
        begin(first, first.isApp ? "boing" : first.face === "asleep" ? "snore" : name, now);
        return;
      }
      for (const actor of actors) {
        if (actor.face === "asleep") continue;
        const distance = actor.stand.position.distanceTo(first.stand.position);
        const name = actor === first ? "spin" : actor.isApp ? "boing" : "hop";
        begin(actor, name, now + distance * 55);
      }
    },
    fidget: (now) => {
      const free = actors.filter((actor) => actor.life.act === null);
      const waiting = free.filter((actor) => actor.face === "waiting");
      const actor = pick(waiting.length > 0 && Math.random() < 0.6 ? waiting : free);
      if (actor === undefined) return;
      if (actor.face === "asleep") return begin(actor, "snore", now);
      if (actor.face === "waiting") return begin(actor, "wobble", now);
      const chance = Math.random();
      if (chance > 0.9 && !actor.isApp) return begin(actor, "hop", now);
      if (chance > 0.45) {
        actor.life.glance = {
          x: Math.random() < 0.5 ? -4.4 : 3.4,
          y: Math.random() * 4 - 1.6,
          until: now + 1100,
        };
      }
      begin(actor, "blink", now);
    },
    step: (now, seconds, gaze) => {
      let moving = false;
      let shadows = false;
      let wakeAt: number | null = null;
      const follow = gaze.calm ? 1 : 1 - Math.exp(-13 * seconds);
      for (const actor of actors) {
        const { life, stand, body, home, rest } = actor;
        const pose: Pose = { lift: 0, squash: 1, turn: 0, roll: 0, eyeX: 0, eyeY: 0, lid: 1 };
        if (life.act !== null) {
          const { ms, pose: strike } = ACTS[life.act.name];
          const t = (now - life.act.at) / ms;
          // The frame after an act puts the shadow back, too.
          if (life.act.name !== "blink") shadows = true;
          if (t >= 1 || gaze.calm) life.act = null;
          else {
            moving = true;
            if (t > 0) strike(t, pose);
          }
        }
        const [x, y] = lookOf(actor, now, gaze);
        life.eyeX += (x - life.eyeX) * follow;
        life.eyeY += (y - life.eyeY) * follow;
        if (Math.abs(x - life.eyeX) + Math.abs(y - life.eyeY) > 0.03) moving = true;
        else [life.eyeX, life.eyeY] = [x, y];
        if (life.glance !== null) wakeAt = Math.min(wakeAt ?? Infinity, life.glance.until);

        actor.layEyes(life.eyeX + pose.eyeX, life.eyeY + pose.eyeY, pose.lid);
        stand.position.y = home.y + pose.lift * (actor.isApp ? 0.5 : 1);
        stand.rotation.y = home.turn + pose.turn;
        const wide = 1 / Math.sqrt(pose.squash);
        body.scale.set(wide, pose.squash * rest.squash, wide);
        const swing = actor.face === "asleep" ? 0 : gaze.sway * (actor.isApp ? 0.3 : 1);
        body.rotation.z = rest.roll + pose.roll + swing;
      }
      return { moving, shadows, wakeAt };
    },
    dispose: () => {
      for (const geometry of owned) geometry.dispose();
    },
  };
}
