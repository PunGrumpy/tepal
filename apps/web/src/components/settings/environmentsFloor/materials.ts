import {
  type BufferGeometry,
  type Color,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
} from "three";

import type { KitLayers } from "./kit";
import { screenPicture } from "./machines";
import type { FloorPalette } from "./palette";

export type FloorMaterials = ReturnType<typeof createMaterials>;

/**
 * Every material for one palette. They outlive a rebuild of the floor: the browser compiles a
 * shader again once its last material is gone, which takes longer than the rest of the rebuild.
 */
export function createMaterials(palette: FloorPalette) {
  const picture = screenPicture(palette);
  const layers = {
    solid: new MeshLambertMaterial({ vertexColors: true }),
    ground: new MeshLambertMaterial({ vertexColors: true }),
    glow: new MeshBasicMaterial({ vertexColors: true }),
    screen: new MeshBasicMaterial({ map: picture }),
  };
  const named = new Map<string, Material>();
  const once = <T extends Material>(name: string, make: () => T): Material => {
    let made = named.get(name);
    if (made === undefined) {
      made = make();
      named.set(name, made);
    }
    return made;
  };
  return {
    layers,
    /** One colour that no light changes. */
    flat: (name: string, colour: Color) =>
      once(`flat ${name}`, () => new MeshBasicMaterial({ color: colour })),
    lit: (name: string, colour: Color) =>
      once(`lit ${name}`, () => new MeshLambertMaterial({ color: colour })),
    /** A body, a little brighter than the light makes it while its owner is awake. */
    body: (name: string, colour: Color, glow: number) =>
      once(
        `body ${name}`,
        () =>
          new MeshLambertMaterial({
            color: colour,
            vertexColors: true,
            emissive: colour,
            emissiveIntensity: glow,
          }),
      ),
    /** Eyes lie close to a face, and turn their back when they are laid on a curve. */
    eyes: (name: string, colour: Color) =>
      once(
        `eyes ${name}`,
        () =>
          new MeshBasicMaterial({
            color: colour,
            side: DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
      ),
    dispose: () => {
      picture.dispose();
      for (const material of Object.values(layers)) material.dispose();
      for (const material of named.values()) material.dispose();
    },
  };
}

/** Pieces that never move, one mesh a layer. */
export function layerMeshes(pieces: KitLayers, materials: FloorMaterials) {
  const group = new Group();
  const geometries: BufferGeometry[] = [];
  for (const [layer, geometry] of pieces) {
    const mesh = new Mesh(geometry, materials.layers[layer]);
    mesh.castShadow = layer === "solid";
    mesh.receiveShadow = layer === "solid" || layer === "ground";
    geometries.push(geometry);
    group.add(mesh);
  }
  return {
    group,
    dispose: () => {
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
