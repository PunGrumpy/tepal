import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  type Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { type FloorColour, type FloorPalette, glows } from "./palette";

/**
 * What one draw call can hold: `solid` casts and takes shadows, `ground` only takes them, `glow`
 * does neither, and `screen` shows the picture of a running screen.
 */
export type KitLayer = "solid" | "ground" | "glow" | "screen";
export type KitLayers = ReadonlyMap<KitLayer, BufferGeometry>;

interface PartOptions {
  /** Corner radius. */
  readonly round?: number;
  readonly layer?: KitLayer;
  readonly rotate?: readonly [x: number, y: number, z: number];
}

const ONE = new Vector3(1, 1, 1);

export function paintGeometry(geometry: BufferGeometry, colour: Color): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) colour.toArray(colours, index * 3);
  return geometry.setAttribute("color", new BufferAttribute(colours, 3));
}

/** Merging needs every piece to carry an index, and the same attributes. */
export function indexed(geometry: BufferGeometry): BufferGeometry {
  if (geometry.getIndex() !== null) return geometry;
  const count = geometry.getAttribute("position").count;
  return geometry.setIndex(Array.from({ length: count }, (_, index) => index));
}

/** Pieces in place, their colours in their corners, so everything of a layer merges into one. */
export class Kit {
  readonly #palette: FloorPalette;
  readonly #parts: Map<KitLayer, BufferGeometry[]>;
  readonly #base: Matrix4;
  readonly #off: boolean;

  constructor(
    palette: FloorPalette,
    off = false,
    parts = new Map<KitLayer, BufferGeometry[]>(),
    base = new Matrix4(),
  ) {
    this.#palette = palette;
    this.#off = off;
    this.#parts = parts;
    this.#base = base;
  }

  at(x: number, y: number, z: number, tilt = 0, turn = 0): Kit {
    const local = new Matrix4()
      .makeRotationFromEuler(new Euler(tilt, turn, 0))
      .setPosition(x, y, z);
    return new Kit(this.#palette, this.#off, this.#parts, this.#base.clone().multiply(local));
  }

  /** The same place with the power on, or off: parts lose their colour and lamps go dark. */
  power(on: boolean): Kit {
    return new Kit(this.#palette, !on, this.#parts, this.#base);
  }

  add(
    geometry: BufferGeometry,
    colour: FloorColour,
    [x, y, z]: readonly [x: number, y: number, z: number],
    { layer = this.#layerOf(colour), rotate = [0, 0, 0] }: PartOptions = {},
  ): void {
    const paint = this.#off ? this.#palette.off(colour) : this.#palette.of(colour);
    const place = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(...rotate)),
      ONE,
    );
    if (layer === "screen") geometry.deleteAttribute("color");
    else paintGeometry(geometry, paint).deleteAttribute("uv");
    this.#push(layer, indexed(geometry).applyMatrix4(place.premultiply(this.#base)));
  }

  /** `y` is the bottom of the piece, as things here stand on something. */
  box(
    [width, height, depth]: readonly [width: number, height: number, depth: number],
    colour: FloorColour,
    [x, y, z]: readonly [x: number, y: number, z: number],
    options: PartOptions = {},
  ): void {
    const geometry =
      options.round === undefined
        ? new BoxGeometry(width, height, depth)
        : new RoundedBoxGeometry(width, height, depth, 2, options.round);
    this.add(geometry, colour, [x, y + height / 2, z], options);
  }

  cylinder(
    radius: number,
    height: number,
    colour: FloorColour,
    [x, y, z]: readonly [x: number, y: number, z: number],
    { top = radius, sides = 18 }: { readonly top?: number; readonly sides?: number } = {},
  ): void {
    this.add(new CylinderGeometry(top, radius, height, sides), colour, [x, y + height / 2, z]);
  }

  /** A display, its middle bottom at the point, showing the picture while its machine runs. */
  display(
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    { on, tilt = 0 }: { readonly on: boolean; readonly tilt?: number },
  ): void {
    const face = this.at(x, y, z, tilt);
    face.box([width + 0.1, height + 0.1, 0.07], "dark", [0, -0.05, 0], { round: 0.03 });
    face
      .power(true)
      .add(new PlaneGeometry(width, height), on ? "screen" : "panel", [0, height / 2, 0.045], {
        layer: on ? "screen" : "ground",
      });
  }

  place(layers: KitLayers, x: number, z: number): void {
    for (const [layer, geometry] of layers) {
      this.#push(layer, geometry.clone().translate(x, 0, z));
    }
  }

  merge(): KitLayers {
    return new Map(
      [...this.#parts].map(([layer, parts]) => [layer, mergeGeometries(parts, false)] as const),
    );
  }

  #layerOf(colour: FloorColour): KitLayer {
    if (!glows(colour)) return "solid";
    return this.#off ? "ground" : "glow";
  }

  #push(layer: KitLayer, geometry: BufferGeometry): void {
    const parts = this.#parts.get(layer);
    if (parts === undefined) this.#parts.set(layer, [geometry]);
    else parts.push(geometry);
  }
}
