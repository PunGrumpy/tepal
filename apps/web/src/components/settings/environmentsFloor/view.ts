import {
  fitFloor,
  FLOOR_CAMERA,
  FLOOR_MARGIN,
  FLOOR_PAD,
  floorItemTop,
  type FloorPlan,
  floorProjection,
} from "@t3tools/client-runtime/environments-floor";
import type { FleetPoint } from "@t3tools/client-runtime/environments-map";

const TURN_MIN = -0.1;
const TURN_MAX = 1.15;
const TURN_PER_PIXEL = 0.005;
const ZOOM_MAX = 2.5;
const EASE_MS = 200;
/** A pad this many pixels to the floor unit is big enough to tell what stands on it. */
const READABLE_SCALE = 48;
/** Labels stand above what they name, so the floor sits a little below the middle. */
const HEADROOM = (FLOOR_MARGIN.top - FLOOR_MARGIN.bottom) / 2;

/** What the camera sees: the picture point at the canvas middle, and pixels to a floor unit. */
export interface FloorCameraFrame {
  readonly azimuth: number;
  readonly u: number;
  readonly v: number;
  readonly scale: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const easeOut = (t: number) => 1 - (1 - t) ** 5;

/** Turning, zooming and moving about one floor, always so that it stays in the canvas. */
export function createFloorView() {
  let plan: FloorPlan | null = null;
  let [width, height] = [0, 0];
  let [azimuth, zoom, panU, panV] = [FLOOR_CAMERA.azimuth as number, 1, 0, 0];
  let shown: FloorCameraFrame | null = null;
  let ease: { readonly from: FloorCameraFrame; readonly at: number } | null = null;

  const fitted = () => {
    const fit = fitFloor(plan!, azimuth, width, height);
    const scale = fit.scale * zoom;
    const slack = (size: number, margin: number, canvas: number) =>
      Math.max(0, (size * scale + margin - canvas) / 2 / scale);
    return {
      ...fit,
      scale,
      slackU: slack(fit.width, FLOOR_MARGIN.x * 2, width),
      slackV: slack(fit.height, FLOOR_MARGIN.top + FLOOR_MARGIN.bottom, height),
    };
  };
  const settle = () => {
    if (plan === null || width === 0 || height === 0) return;
    const { slackU, slackV } = fitted();
    panU = clamp(panU, -slackU, slackU);
    panV = clamp(panV, -slackV, slackV);
  };
  const target = (): FloorCameraFrame => {
    const { u, v, scale } = fitted();
    return { azimuth, u: u + panU, v: v + HEADROOM / scale + panV, scale };
  };
  const start = (eased: boolean) => {
    ease = eased && shown !== null ? { from: shown, at: performance.now() } : null;
    settle();
  };
  const reset = () => {
    [azimuth, zoom, panU, panV] = [FLOOR_CAMERA.azimuth, 1, 0, 0];
  };

  return {
    get ready() {
      return plan !== null && width > 0 && height > 0;
    },
    get fitted() {
      return azimuth === FLOOR_CAMERA.azimuth && zoom === 1 && panU === 0 && panV === 0;
    },
    get pannable() {
      const { slackU, slackV } = fitted();
      return slackU > 0.01 || slackV > 0.01;
    },
    /** `moved` is whether anything stands somewhere else than in the plan before. */
    show: (next: FloorPlan, moved: boolean, eased: boolean) => {
      plan = next;
      if (!moved) return;
      if (zoom !== 1) reset();
      start(eased);
    },
    resize: (nextWidth: number, nextHeight: number) => {
      [width, height] = [nextWidth, nextHeight];
      start(false);
    },
    turn: (dx: number) => {
      const before = azimuth;
      azimuth = clamp(azimuth - dx * TURN_PER_PIXEL, TURN_MIN, TURN_MAX);
      start(false);
      return azimuth - before;
    },
    pan: (dx: number, dy: number) => {
      const { scale } = fitted();
      panU -= dx / scale;
      panV += dy / scale;
      start(false);
    },
    zoom: (factor: number, anchor: FleetPoint | undefined, eased: boolean) => {
      const before = target();
      zoom = clamp(zoom * factor, 1, ZOOM_MAX);
      const after = target();
      const { x, y } = anchor ?? { x: width / 2, y: height / 2 };
      // The floor under the anchor stays under it.
      const shrink = 1 / before.scale - 1 / after.scale;
      panU += (x - width / 2) * shrink;
      panV += (height / 2 - y + HEADROOM) * shrink;
      start(eased);
    },
    fit: (eased: boolean) => {
      reset();
      start(eased);
    },
    reveal: (itemId: string, readable: boolean) => {
      const item = plan?.items.find((entry) => entry.id === itemId);
      if (item === undefined) return;
      const project = floorProjection(azimuth);
      const top = floorItemTop(item);
      const middle = project(item.x, top / 2, item.z);
      const frame = target();
      const small = readable && frame.scale < READABLE_SCALE;
      const reach = (FLOOR_PAD.width / 2) * frame.scale;
      const outside =
        Math.abs(middle.u - frame.u) * frame.scale > width / 2 - reach ||
        Math.abs(middle.v - frame.v) * frame.scale > height / 2 - reach;
      if (!small && !outside) return;
      if (small) zoom = clamp((zoom * READABLE_SCALE) / frame.scale, 1, ZOOM_MAX);
      const fit = fitted();
      panU = middle.u - fit.u;
      panV = middle.v - fit.v - HEADROOM / fit.scale;
      start(false);
    },
    /** The frame to draw at a moment, and whether it is still on its way. */
    frame: (now: number): { readonly camera: FloorCameraFrame; readonly moving: boolean } => {
      const to = target();
      const t = ease === null ? 1 : clamp((now - ease.at) / EASE_MS, 0, 1);
      if (ease === null || t === 1) {
        ease = null;
        shown = to;
        return { camera: to, moving: false };
      }
      const { from } = ease;
      const mix = (a: number, b: number) => a + (b - a) * easeOut(t);
      // Sizes mix as floor units to a pixel: then an anchored zoom holds its anchor all the way.
      shown = {
        azimuth: mix(from.azimuth, to.azimuth),
        u: mix(from.u, to.u),
        v: mix(from.v, to.v),
        scale: 1 / mix(1 / from.scale, 1 / to.scale),
      };
      return { camera: shown, moving: true };
    },
  };
}
