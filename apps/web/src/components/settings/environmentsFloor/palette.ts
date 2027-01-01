import type { FloorTint } from "@t3tools/client-runtime/environments-floor";
import { Color } from "three";

export type FloorAppearance = "light" | "dark";

const DARK = {
  violet: "#8f63f4",
  blue: "#2f8cff",
  pink: "#f0479b",
  teal: "#12b8a0",
  lime: "#6fa63a",
  shell: "#f4f4f2",
  face: "#17181a",
  eye: "#ffffff",
  mat: "#2a2c2e",
  deck: "#4b4c4e",
  deckAlt: "#434446",
  skirt: "#2a2b2c",
  rim: "#6a6b6d",
  panel: "#1f2021",
  wall: "#a9abad",
  wallAlt: "#7f8183",
  white: "#dededc",
  dark: "#26282a",
  wood: "#a5764c",
  woodAlt: "#93673f",
  metal: "#8b8e91",
  road: "#333435",
  leaf: "#4f9a5e",
  pot: "#b06a45",
  screen: "#8fc4ea",
  led: "#5fd39a",
  cloud: "#f0f0ee",
  line: "#f2f2f2",
  idle: "#6b6b6b",
  cable: "#b9bbbd",
  warn: "#f5a524",
  bad: "#f2645f",
  out: "#60a5fa",
  in: "#5eead4",
  ring: "#f2f2f2",
  ground: "#3a3a3c",
};

export type FloorColour = keyof typeof DARK;

const LIGHT: Record<FloorColour, string> = {
  violet: "#7f52ec",
  blue: "#1a7bf2",
  pink: "#e8368c",
  teal: "#0aa38d",
  lime: "#659a33",
  shell: "#26272a",
  face: "#ffffff",
  eye: "#0d0d0d",
  mat: "#aeb1b4",
  deck: "#d9dadb",
  deckAlt: "#cfd0d2",
  skirt: "#a9abad",
  rim: "#f1f1f1",
  panel: "#8f9193",
  wall: "#f1f1f0",
  wallAlt: "#c3c5c7",
  white: "#ffffff",
  dark: "#4a4d50",
  wood: "#d8ab7d",
  woodAlt: "#cb9b6b",
  metal: "#b4b7ba",
  road: "#e3e4e5",
  leaf: "#5fae6e",
  pot: "#c98058",
  screen: "#cfe8fb",
  led: "#2fae74",
  cloud: "#ffffff",
  line: "#0d0d0d",
  idle: "#9a9a9a",
  cable: "#75787b",
  warn: "#d97706",
  bad: "#dc2626",
  out: "#1d4ed8",
  in: "#0d9488",
  ring: "#0d0d0d",
  ground: "#b9babc",
};

/** Lit by itself, not by the sun: signs, screens and lamps. */
const GLOWING: ReadonlySet<FloorColour> = new Set([
  "eye",
  "face",
  "screen",
  "led",
  "line",
  "idle",
  "cable",
  "warn",
  "bad",
  "out",
  "in",
  "ring",
]);
export const glows = (colour: FloorColour) => GLOWING.has(colour);

export interface FloorPalette {
  readonly appearance: FloorAppearance;
  readonly of: (colour: FloorColour) => Color;
  /** The colour of a part with its power off. */
  readonly off: (colour: FloorColour) => Color;
  readonly asleep: (tint: FloorTint) => Color;
  readonly sky: number;
  readonly sun: number;
}

export function floorPalette(appearance: FloorAppearance): FloorPalette {
  const hex = appearance === "dark" ? DARK : LIGHT;
  const of = (colour: FloorColour) => new Color(hex[colour]);
  return {
    appearance,
    of,
    off: (colour) => (glows(colour) ? of("dark") : of(colour).lerp(of("deckAlt"), 0.62)),
    asleep: (tint) => of(tint).lerp(of("deckAlt"), 0.62),
    sky: appearance === "dark" ? 1.5 : 1.9,
    sun: appearance === "dark" ? 2.6 : 2,
  };
}
