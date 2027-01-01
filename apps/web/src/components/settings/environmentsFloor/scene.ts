import {
  FLOOR_CAMERA,
  floorItemTop,
  type FloorLight,
  floorMachineZ,
  FLOOR_PAD,
  type FloorPlan,
  floorResidentSpot,
  lightFloor,
} from "@t3tools/client-runtime/environments-floor";
import type { FleetPoint, FleetRect } from "@t3tools/client-runtime/environments-map";
import {
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  OrthographicCamera,
  PCFShadowMap,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";

import { releaseBodies } from "./bodies";
import { createCables, placePosts } from "./cables";
import { Kit } from "./kit";
import { createLanes, type LanePieces, placeSockets } from "./lanes";
import { groundLayers, groundOf, machineShelf } from "./machines";
import { createMaterials, layerMeshes } from "./materials";
import { type FloorAppearance, floorPalette } from "./palette";
import { createResidents, type FloorLife, placeSleepMarks, releaseHead } from "./residents";
import { createFloorView } from "./view";

export interface FloorFrame {
  /**
   * Where each item's and each cable's label points, in canvas pixels, by id. The same map as in
   * the last frame while the camera and the plan are.
   */
  readonly anchors: ReadonlyMap<string, FleetPoint>;
  /** Where everyone's face is, for labels to stay off. */
  readonly faces: ReadonlyArray<FleetRect>;
  /** The view is the one `fit` returns to. */
  readonly fitted: boolean;
  /** Part of the floor is out of view, so a drag moves it instead of turning it. */
  readonly pannable: boolean;
}

export interface FloorHit {
  readonly kind: "item" | "cable";
  readonly id: string;
}

export interface FloorScene {
  readonly update: (plan: FloorPlan, appearance: "light" | "dark") => void;
  readonly light: (light: FloorLight) => void;
  readonly resize: (width: number, height: number) => void;
  readonly hitAt: (point: FleetPoint) => FloorHit | null;
  /** Everyone awake looks at a point on the canvas; null when the pointer has left. */
  readonly lookAt: (point: FleetPoint | null) => void;
  /** One small act that ends. `cheer` starts at this item and spreads. */
  readonly act: (itemId: string, act: "poke" | "cheer") => void;
  /** Pixels of horizontal drag. */
  readonly turn: (dx: number) => void;
  readonly pan: (dx: number, dy: number) => void;
  readonly zoom: (factor: number, anchor?: FleetPoint, eased?: boolean) => void;
  readonly fit: (eased?: boolean) => void;
  /** Brings an item into view if it is not; `readable` also zooms in when it is too small. */
  readonly reveal: (itemId: string, readable?: boolean) => void;
  readonly dispose: () => void;
}

const CAMERA_DISTANCE = 80;
/** How near a cable a point has to be, in canvas pixels, to mean it. */
const CABLE_HIT = 9;
const FIDGET_MS = { min: 6_000, max: 12_000 } as const;

let slowGraphics: boolean | undefined;

/** Whether the browser draws without a graphics card. Asked on a canvas of its own, once. */
function drawsInSoftware(): boolean {
  if (slowGraphics !== undefined) return slowGraphics;
  const drawerOf = (strict: boolean) => {
    const context = document
      .createElement("canvas")
      .getContext("webgl2", { failIfMajorPerformanceCaveat: strict });
    if (context === null) return null;
    const names = context.getExtension("WEBGL_debug_renderer_info");
    const name = context.getParameter(names?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER);
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return String(name);
  };
  const drawer = drawerOf(true);
  // Chrome can hand out SwiftShader without calling it a caveat.
  slowGraphics =
    drawer === null
      ? drawerOf(false) !== null
      : /swiftshader|llvmpipe|softpipe|software|basic render/i.test(drawer);
  return slowGraphics;
}

const distanceToSegment = (point: FleetPoint, from: FleetPoint, to: FleetPoint) => {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const length = dx * dx + dy * dy || 1;
  const along = ((point.x - from.x) * dx + (point.y - from.y) * dy) / length;
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(point.x - from.x - dx * t, point.y - from.y - dy * t);
};

const boxAt = (x: number, z: number, width: number, height: number, depth: number) =>
  new Box3(
    new Vector3(x - width / 2, 0, z - depth / 2),
    new Vector3(x + width / 2, height, z + depth / 2),
  );

/** What an appearance takes, kept until the appearance changes. */
const createPaint = (appearance: FloorAppearance) => {
  const palette = floorPalette(appearance);
  const lanes: LanePieces = new Map();
  return {
    appearance,
    palette,
    materials: createMaterials(palette),
    shelf: machineShelf(palette),
    lanes,
  };
};

/** Everything drawn for one plan but the ground under it. */
function createFloor(
  plan: FloorPlan,
  { palette, materials, shelf, lanes: lanePieces }: ReturnType<typeof createPaint>,
  lives: Map<string, FloorLife>,
) {
  const kit = new Kit(palette);
  for (const item of plan.items) kit.place(shelf(item), item.x, item.z);
  placeSockets(kit, plan);
  placePosts(kit, plan);
  placeSleepMarks(kit, plan);
  const still = layerMeshes(kit.merge(), materials);

  const edges = new Kit(palette);
  const [width, depth] = [FLOOR_PAD.width - 0.1, FLOOR_PAD.depth - 0.25];
  for (const side of [-0.5, 0.5]) {
    edges.box([width, 0.05, 0.06], "ring", [0, 0.02, side * depth]);
    edges.box([0.06, 0.05, depth], "ring", [side * width, 0.02, 0]);
  }
  const ring = new Mesh(edges.merge().get("glow"), materials.layers.glow);
  ring.visible = false;

  const lanes = createLanes(plan, palette, materials, lanePieces);
  const cables = createCables(plan, palette, materials);
  const residents = createResidents(plan, palette, materials, lives);
  const group = new Group();
  group.add(still.group, ring, lanes.mesh, cables.group, residents.group);

  return {
    group,
    cables,
    residents,
    anchors: [
      ...plan.items.map(
        (item) =>
          [item.id, new Vector3(item.x, floorItemTop(item) + 0.05, floorMachineZ(item))] as const,
      ),
      ...cables.tops,
    ],
    faces: plan.items.flatMap((item) => {
      if (item.model === "app") return [{ middle: new Vector3(item.x, 1.3, item.z), size: 1.7 }];
      if (item.resident === null) return [];
      const { x, z } = floorResidentSpot(item);
      return [{ middle: new Vector3(x, 0.65, z), size: 1 }];
    }),
    targets: plan.items.flatMap((item) => {
      const spot = floorResidentSpot(item);
      return [
        boxAt(item.x, item.z, FLOOR_PAD.width, 0.05, FLOOR_PAD.depth),
        boxAt(item.x, floorMachineZ(item), 2.5, floorItemTop(item), 1.25),
        ...(item.resident === null ? [] : [boxAt(spot.x, spot.z, 1.15, 1.25, 0.8)]),
      ].map((box) => ({ id: item.id, box }));
    }),
    light: ({ cables: tones, lanes: lit, ring: ringed }: FloorLight) => {
      cables.light(tones);
      lanes.light(lit);
      const item = plan.items.find((entry) => entry.id === ringed);
      ring.visible = item !== undefined;
      if (item !== undefined) ring.position.set(item.x, 0, item.z);
    },
    dispose: () => {
      still.dispose();
      ring.geometry.dispose();
      lanes.dispose();
      cables.dispose();
      residents.dispose();
    },
  };
}

/** What moves things: who stands where. Their state and their links' health do not. */
const placement = ({ items, bounds }: FloorPlan) =>
  JSON.stringify([items.map(({ id, model, x, z }) => [id, model, x, z]), bounds]);

/** Throws when the browser cannot draw it. */
export function createFloorScene(
  canvas: HTMLCanvasElement,
  { onFrame }: { readonly onFrame: (frame: FloorFrame) => void },
): FloorScene {
  const software = drawsInSoftware();
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  // Asking for a shader's errors makes the page wait for the compiler.
  renderer.debug.checkShaderErrors = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, CAMERA_DISTANCE * 2);
  const sky = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.07;
  sun.shadow.bias = -0.0004;
  scene.add(sky, sun, sun.target);

  const view = createFloorView();
  const lives = new Map<string, FloorLife>();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => software || motion.matches;
  const point = new Vector3();
  const raycaster = new Raycaster();

  let [width, height] = [0, 0];
  let current: {
    readonly key: string;
    readonly placement: string;
    readonly floor: ReturnType<typeof createFloor>;
  } | null = null;
  let paint: ReturnType<typeof createPaint> | null = null;
  let ground: (ReturnType<typeof layerMeshes> & { readonly key: string }) | null = null;
  let light: FloorLight | null = null;
  let pointer: FleetPoint | null = null;
  let anchors: ReadonlyMap<string, FleetPoint> = new Map();
  let faces: ReadonlyArray<FleetRect> = [];
  let aimed = "";
  let sway = { angle: 0, speed: 0 };
  let lastFrame = 0;
  let frameRequest: number | null = null;
  let wakeTimer: number | null = null;
  let fidgetTimer: number | null = null;
  let onScreen = true;

  const request = () => {
    frameRequest ??= requestAnimationFrame(draw);
  };

  const toCanvas = (at: Vector3): FleetPoint => {
    point.copy(at).project(camera);
    return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
  };

  /** Points the camera, and says whether it is still on its way. */
  const aim = (now: number) => {
    const { camera: at, moving } = view.frame(now);
    const { elevation } = FLOOR_CAMERA;
    camera.position.set(
      Math.sin(at.azimuth) * Math.cos(elevation) * CAMERA_DISTANCE,
      Math.sin(elevation) * CAMERA_DISTANCE,
      Math.cos(at.azimuth) * Math.cos(elevation) * CAMERA_DISTANCE,
    );
    camera.lookAt(0, 0, 0);
    const [halfWidth, halfHeight] = [width / at.scale / 2, height / at.scale / 2];
    camera.left = at.u - halfWidth;
    camera.right = at.u + halfWidth;
    camera.top = at.v + halfHeight;
    camera.bottom = at.v - halfHeight;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const next = `${current?.key} ${width} ${height} ${at.azimuth} ${at.u} ${at.v} ${at.scale}`;
    if (next !== aimed && current !== null) {
      aimed = next;
      anchors = new Map(current.floor.anchors.map(([id, place]) => [id, toCanvas(place)]));
      faces = current.floor.faces.map(({ middle, size }) => {
        const { x, y } = toCanvas(middle);
        const side = size * at.scale;
        return { x: x - side / 2, y: y - side / 2, width: side, height: side };
      });
    }
    return moving;
  };

  const settleSway = (seconds: number) => {
    if (calm()) sway = { angle: 0, speed: 0 };
    // A spring counted in sixtieths, so it swings alike at any frame rate.
    for (let step = Math.max(1, Math.round(seconds * 60)); step > 0; step -= 1) {
      sway.speed += -sway.angle * 0.12 - sway.speed * 0.2;
      sway.angle += sway.speed;
    }
    if (Math.abs(sway.angle) + Math.abs(sway.speed) > 0.002) return true;
    sway = { angle: 0, speed: 0 };
    return false;
  };

  function draw(now: number) {
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    frameRequest = null;
    if (current === null || !view.ready || renderer.getContext().isContextLost()) return;
    const seconds = Math.min(0.1, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    const aiming = aim(now);
    const swaying = settleSway(seconds);
    const { moving, shadows, wakeAt } = current.floor.residents.step(now, seconds, {
      pointer,
      pair: light?.pair ?? null,
      calm: calm(),
      sway: sway.angle,
      toCanvas,
    });
    if (shadows) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    onFrame({ anchors, faces, fitted: view.fitted, pannable: view.pannable });
    if (aiming || swaying || moving) request();
    else if (wakeAt !== null) {
      if (wakeTimer !== null) window.clearTimeout(wakeTimer);
      wakeTimer = window.setTimeout(request, Math.max(0, wakeAt - now) + 1);
    }
  }

  /** Someone does something small now and then, but only for a person who can see it. */
  const scheduleFidget = () => {
    if (fidgetTimer !== null) window.clearTimeout(fidgetTimer);
    fidgetTimer = null;
    if (!onScreen || document.visibilityState !== "visible" || calm()) return;
    const wait = FIDGET_MS.min + Math.random() * (FIDGET_MS.max - FIDGET_MS.min);
    fidgetTimer = window.setTimeout(() => {
      current?.floor.residents.fidget(performance.now());
      request();
      scheduleFidget();
    }, wait);
  };
  const onMotionChange = () => {
    scheduleFidget();
    request();
  };
  const onRestored = () => {
    renderer.shadowMap.needsUpdate = true;
    request();
  };
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? false;
    scheduleFidget();
  });
  visibility.observe(canvas);
  motion.addEventListener("change", onMotionChange);
  document.addEventListener("visibilitychange", scheduleFidget);
  canvas.addEventListener("webglcontextrestored", onRestored);
  scheduleFidget();

  const aimSun = ({ bounds }: FloorPlan) => {
    const { minX, maxX, minZ, maxZ } = bounds;
    const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
    const reach = Math.hypot(maxX - minX, maxZ - minZ, 3.3) / 2 + 0.5;
    sun.target.position.set(x, 1.2, z);
    sun.position.set(x - reach * 0.55, 1.2 + reach * 1.5, z + reach * 0.75);
    const box = sun.shadow.camera;
    [box.left, box.bottom, box.right, box.top] = [-reach, -reach, reach, reach];
    [box.near, box.far] = [0.1, reach * 4];
    box.updateProjectionMatrix();
  };

  return {
    update: (plan, appearance) => {
      const key = `${appearance} ${JSON.stringify(plan)}`;
      if (current?.key === key) return;
      if (paint?.appearance !== appearance) {
        paint?.materials.dispose();
        paint = createPaint(appearance);
        sky.groundColor.copy(paint.palette.of("ground"));
        sky.intensity = paint.palette.sky;
        sun.intensity = paint.palette.sun;
      }
      const under = groundOf(plan);
      const groundKey = `${appearance} ${JSON.stringify(under)}`;
      if (ground?.key !== groundKey) {
        if (ground !== null) {
          scene.remove(ground.group);
          ground.dispose();
        }
        const layers = groundLayers(under, paint.palette);
        ground = { ...layerMeshes(layers, paint.materials), key: groundKey };
        scene.add(ground.group);
      }
      const floor = createFloor(plan, paint, lives);
      // Cables of a new plan have no light yet, so they start in the light of nothing chosen.
      floor.light(light ?? lightFloor(plan, { selection: null, pointed: null }));
      if (current !== null) {
        scene.remove(current.floor.group);
        current.floor.dispose();
      }
      scene.add(floor.group);
      const place = placement(plan);
      view.show(plan, current?.placement !== place, current !== null && !calm());
      current = { key, placement: place, floor };
      aimSun(plan);
      renderer.shadowMap.needsUpdate = true;
      request();
    },
    light: (next) => {
      light = next;
      if (current === null) return;
      current.floor.light(next);
      renderer.shadowMap.needsUpdate = true;
      request();
    },
    resize: (nextWidth, nextHeight) => {
      const ratio = software ? 1 : Math.min(window.devicePixelRatio, 2);
      if (nextWidth === width && nextHeight === height && ratio === renderer.getPixelRatio()) {
        return;
      }
      [width, height] = [nextWidth, nextHeight];
      if (width === 0 || height === 0) return;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      view.resize(width, height);
      // Resizing clears the canvas, and a frame asked for now could come after it is shown.
      draw(performance.now());
    },
    hitAt: (at) => {
      if (current === null || !view.ready) return null;
      aim(performance.now());
      let nearest: { readonly id: string; readonly distance: number } | null = null;
      for (const { id, points } of current.floor.cables.drawn()) {
        const line = points.map(toCanvas);
        for (let index = 1; index < line.length; index += 1) {
          const distance = distanceToSegment(at, line[index - 1]!, line[index]!);
          if (distance < (nearest?.distance ?? CABLE_HIT)) nearest = { id, distance };
        }
      }
      if (nearest !== null) return { kind: "cable", id: nearest.id };
      const place = new Vector2((at.x / width) * 2 - 1, 1 - (at.y / height) * 2);
      raycaster.setFromCamera(place, camera);
      const { ray } = raycaster;
      for (const { id, box } of current.floor.targets) {
        const hit = ray.intersectBox(box, point);
        const distance = hit === null ? Infinity : hit.distanceTo(ray.origin);
        if (distance < (nearest?.distance ?? Infinity)) nearest = { id, distance };
      }
      return nearest === null ? null : { kind: "item", id: nearest.id };
    },
    lookAt: (at) => {
      if (pointer === at) return;
      pointer = at;
      if (!calm()) request();
    },
    act: (itemId, act) => {
      if (calm()) return;
      current?.floor.residents.start(itemId, act, performance.now());
      request();
    },
    turn: (dx) => {
      if (!view.ready) return;
      const turned = view.turn(dx);
      if (!calm()) sway.speed += turned * 0.9;
      request();
    },
    pan: (dx, dy) => {
      if (!view.ready) return;
      view.pan(dx, dy);
      request();
    },
    zoom: (factor, anchor, eased = true) => {
      if (!view.ready) return;
      view.zoom(factor, anchor, eased && !calm());
      request();
    },
    fit: (eased = true) => {
      if (!view.ready) return;
      view.fit(eased && !calm());
      request();
    },
    reveal: (itemId, readable = false) => {
      if (!view.ready) return;
      view.reveal(itemId, readable);
      request();
    },
    dispose: () => {
      visibility.disconnect();
      motion.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", scheduleFidget);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (frameRequest !== null) cancelAnimationFrame(frameRequest);
      if (wakeTimer !== null) window.clearTimeout(wakeTimer);
      if (fidgetTimer !== null) window.clearTimeout(fidgetTimer);
      current?.floor.dispose();
      current = null;
      ground?.dispose();
      paint?.materials.dispose();
      releaseBodies();
      releaseHead();
      sun.dispose();
      // React may make a second scene on this canvas, whose renderer takes the context for new.
      renderer.resetState();
      renderer.dispose();
    },
  };
}
