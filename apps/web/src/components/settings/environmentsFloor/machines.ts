import {
  FLOOR_CRATES_MAX,
  FLOOR_PAD,
  type FloorItem,
  floorMachineZ,
  type FloorModel,
  type FloorPlan,
} from "@t3tools/client-runtime/environments-floor";
import { CanvasTexture, ConeGeometry, CylinderGeometry, SRGBColorSpace } from "three";

import { melt, skin } from "./bodies";
import { Kit, type KitLayers } from "./kit";
import type { FloorPalette } from "./palette";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function plant(kit: Kit, x: number, z: number) {
  kit.cylinder(0.09, 0.18, "pot", [x, 0, z], { top: 0.12, sides: 10 });
  for (const leaf of range(5)) {
    const [cos, sin] = [Math.cos(leaf * 1.26), Math.sin(leaf * 1.26)];
    kit.add(new ConeGeometry(0.055, 0.36, 5), "leaf", [x + cos * 0.07, 0.32, z + sin * 0.07], {
      rotate: [sin * 0.5, 0, -cos * 0.5],
    });
  }
}

function desk(kit: Kit, width: number) {
  kit.box([width, 0.09, 1.15], "woodAlt", [0, 0.5, 0], { round: 0.03 });
  for (const side of [-1, 1]) {
    kit.box([0.09, 0.5, 0.95], "metal", [side * (width / 2 - 0.16), 0, 0]);
  }
}

/** A display on its stand, and a keyboard before it. */
function workplace(kit: Kit, on: boolean, x: number, width: number, height: number) {
  kit.display(width, height, x, 0.83, -0.18, { on });
  kit.cylinder(0.05, 0.25, "metal", [x, 0.59, -0.2]);
  kit.box([0.48, 0.03, 0.32], "metal", [x, 0.59, -0.18], { round: 0.01 });
  kit.box([0.78, 0.03, 0.25], on ? "white" : "dark", [x, 0.59, 0.33], { round: 0.01 });
}

function tower(kit: Kit, on: boolean) {
  desk(kit, 2.5);
  workplace(kit, on, -0.5, 1.25, 0.8);
  kit.box([0.52, 0.98, 0.86], "dark", [0.8, 0.59, -0.05], { round: 0.04 });
  for (const y of [0.82, 1.2]) {
    const fan = new CylinderGeometry(0.15, 0.15, 0.03, 20);
    kit.add(fan, on ? "screen" : "wallAlt", [0.8, y, 0.385], { rotate: [Math.PI / 2, 0, 0] });
  }
}

/** A small Mac beside its display: the Studio is the tall one. */
function smallMac(kit: Kit, on: boolean, size: number, height: number) {
  desk(kit, 2.5);
  workplace(kit, on, -0.42, 1.4, 0.84);
  kit.box([size, height, size], "white", [0.78, 0.59, 0], { round: Math.min(0.09, height / 3) });
  const front = size / 2;
  for (const x of [-0.18, -0.06]) {
    kit.box([0.07, 0.03, 0.02], "dark", [0.78 + x, 0.59 + height * 0.3, front]);
  }
  kit.box([0.035, 0.035, 0.02], "led", [0.78 + size / 3, 0.59 + height * 0.3, front]);
}

type Build = (kit: Kit, on: boolean, count: number) => void;

const MODELS: Record<FloorModel, Build> = {
  app: (kit) => {
    kit.box([2.9, 0.16, 2], "wallAlt", [0, 0, 0], { round: 0.05 });
    kit.box([2.6, 0.14, 1.7], "metal", [0, 0.16, 0], { round: 0.05 });
  },
  server: (kit) => {
    for (const rack of range(3)) {
      const x = (rack - 1) * 0.86;
      kit.box([0.8, 1.75, 0.95], "wall", [x, 0, -0.1], { round: 0.05 });
      kit.box([0.62, 1.36, 0.04], "dark", [x, 0.14, 0.385]);
      kit.box([0.62, 0.07, 0.05], "led", [x, 1.58, 0.38]);
      for (const row of range(6)) {
        kit.box([0.54, 0.02, 0.05], "wallAlt", [x, 0.32 + row * 0.2, 0.395]);
        for (const lamp of range(3)) {
          if ((rack * 7 + row * 5 + lamp * 3) % 4 === 0) continue;
          kit.box([0.05, 0.045, 0.03], (rack + row + lamp) % 3 === 0 ? "led" : "screen", [
            x - 0.2 + lamp * 0.1,
            0.22 + row * 0.2,
            0.41,
          ]);
        }
      }
      for (const slot of range(5)) {
        kit.box([0.56, 0.03, 0.06], "dark", [x, 1.75, -0.36 + slot * 0.13]);
      }
    }
  },
  cloud: (kit) => {
    kit.box([2.3, 0.85, 1.25], "wall", [0, 0, -0.05], { round: 0.05 });
    kit.box([2.42, 0.1, 1.37], "wallAlt", [0, 0.85, -0.05], { round: 0.04 });
    for (const window of range(4)) {
      kit.box([0.4, 0.42, 0.03], "screen", [-0.78 + window * 0.52, 0.24, 0.585]);
    }
    for (const x of [-0.78, 0.78]) {
      kit.cylinder(0.24, 0.12, "dark", [x, 0.95, -0.1]);
      kit.cylinder(0.17, 0.03, "metal", [x, 1.07, -0.1]);
    }
    kit.cylinder(0.045, 0.75, "metal", [0, 0.95, -0.05]);
    kit.add(cloudSign().clone().scale(1, 0.82, 1), "cloud", [0, 1.95, -0.05]);
  },
  laptop: (kit, on) => {
    desk(kit, 2.3);
    kit.box([1.55, 0.07, 1], "metal", [-0.05, 0.59, 0.05], { round: 0.03 });
    kit.box([1.3, 0.012, 0.42], "dark", [-0.05, 0.66, -0.1]);
    kit.box([0.42, 0.012, 0.26], "wallAlt", [-0.05, 0.66, 0.33]);
    kit.display(1.45, 0.95, -0.05, 0.68, -0.47, { on, tilt: -0.24 });
    kit.cylinder(0.085, 0.17, "white", [0.95, 0.59, 0.2], { sides: 14 });
  },
  desktop: tower,
  linux: tower,
  "mac-studio": (kit, on) => smallMac(kit, on, 0.72, 0.36),
  "mac-mini": (kit, on) => smallMac(kit, on, 0.56, 0.15),
  crates: (kit, _on, count) => {
    for (const crate of range(Math.min(count, FLOOR_CRATES_MAX))) {
      const [x, z] = CRATE_SPOTS[crate]!;
      const y = (crate < 4 ? 0 : crate < 7 ? 1 : 2) * 0.57;
      kit.box([0.78, 0.55, 0.7], crate % 2 === 0 ? "wall" : "wallAlt", [x + 0.12, y, z - 0.05], {
        round: 0.03,
      });
      kit.box([0.8, 0.05, 0.08], "dark", [x + 0.12, y + 0.25, z + 0.3]);
    }
  },
};

const CRATE_SPOTS = [
  [-0.62, -0.35],
  [0.3, -0.35],
  [-0.62, 0.45],
  [0.3, 0.45],
  [-0.3, -0.3],
  [0.5, -0.2],
  [-0.3, 0.45],
  [0, 0],
  [0.1, 0.1],
] as const;

let sign: ReturnType<typeof skin> | undefined;
function cloudSign() {
  sign ??= skin(
    melt(
      [
        [0, 0.08, 0.4],
        [-0.42, -0.03, 0.28, 0.02],
        [0.42, -0.02, 0.31],
        [0.16, 0.05, 0.28, 0.2],
        [-0.2, 0.02, 0.26, 0.18],
      ],
      0.045,
    ),
    1,
    [0.8, 0.5, 0.5],
  );
  return sign;
}

/**
 * One of each machine for a palette, on its pad, the middle of the pad at 0, 0. Twelve servers
 * are twelve copies of the same pieces.
 */
export function machineShelf(palette: FloorPalette) {
  const made = new Map<string, KitLayers>();
  return (item: FloorItem): KitLayers => {
    const { model, powered, row } = item;
    const count = Math.min(item.count, FLOOR_CRATES_MAX);
    const key = [model, row, powered, model === "crates" && count].join(" ");
    let layers = made.get(key);
    if (layers === undefined) {
      const kit = new Kit(palette);
      const z = floorMachineZ({ z: 0, row });
      MODELS[model](kit.at(0, 0, z).power(powered && model !== "crates"), powered, count);
      if (row !== "middle") {
        const pad = [FLOOR_PAD.width - 0.3, 0.025, FLOOR_PAD.depth - 0.45] as const;
        const colour = row === "front" ? "mat" : "road";
        kit.box(pad, colour, [0, 0.005, 0], { round: 0.01, layer: "ground" });
      }
      if (row === "front") plant(kit.power(powered), -1.35, z - 0.35);
      layers = kit.merge();
      made.set(key, layers);
    }
    return layers;
  };
}

type Span = readonly [from: number, to: number];

function slab(kit: Kit, [x0, x1]: Span, [z0, z1]: Span, wood: boolean) {
  const [width, depth] = [x1 - x0, z1 - z0];
  const at = kit.at((x0 + x1) / 2, 0, (z0 + z1) / 2);
  at.box([width + 0.24, 0.42, depth + 0.24], "skirt", [0, -0.46, 0], { round: 0.05 });
  at.box([width + 0.3, 0.1, depth + 0.3], "rim", [0, -0.13, 0], { round: 0.03 });
  const panels = (length: number) => {
    const count = Math.max(2, Math.round(length / 0.95));
    const step = length / count;
    return range(count).map((panel) => ({ at: -length / 2 + step * (panel + 0.5), step }));
  };
  for (const { at: x, step } of panels(width)) {
    at.box([step - 0.14, 0.18, 0.03], "panel", [x, -0.37, depth / 2 + 0.12]);
  }
  for (const { at: z, step } of panels(depth)) {
    at.box([0.03, 0.18, step - 0.14], "panel", [width / 2 + 0.12, -0.37, z]);
  }
  at.box([width, 0.02, depth], "skirt", [0, -0.02, 0], { layer: "ground" });
  const columns = wood ? 1 : Math.round(width / 0.72);
  const rows = Math.round(depth / (wood ? 0.3 : 0.72));
  const [tileWidth, tileDepth] = [width / columns, depth / rows];
  for (const column of range(columns)) {
    for (const row of range(rows)) {
      const odd = (column + row) % 2 === 1;
      at.box(
        [tileWidth - 0.025, 0.03, tileDepth - 0.025],
        wood ? (odd ? "wood" : "woodAlt") : odd ? "deck" : "deckAlt",
        [tileWidth * (column + 0.5) - width / 2, -0.01, tileDepth * (row + 0.5) - depth / 2],
        { layer: "ground" },
      );
    }
  }
}

/** Low rails close the two far sides. */
function rail(kit: Kit, from: readonly [x: number, z: number], length: number, across: boolean) {
  const [x, z] = from;
  const posts = Math.max(1, Math.round(length / 1.1));
  for (const post of range(posts + 1)) {
    const along = (length * post) / posts;
    kit.box([0.05, 0.42, 0.05], "metal", [x + (across ? along : 0), 0, z + (across ? 0 : along)]);
  }
  for (const y of [0.2, 0.4]) {
    kit.box(across ? [length, 0.04, 0.04] : [0.04, 0.04, length], "metal", [
      x + (across ? length / 2 : 0),
      y,
      z + (across ? 0 : length / 2),
    ]);
  }
}

/** The seam between the two floors. */
const SEAM = 0.32;

type Ground = Pick<FloorPlan, "bounds" | "frontZ"> & {
  /** Where lanes cross to the front floor, and how wide the way is. */
  readonly ramps: ReadonlyArray<readonly [x: number, width: number]>;
};

export const groundOf = ({ bounds, frontZ, items }: FloorPlan): Ground => ({
  bounds,
  frontZ,
  ramps: items.flatMap(({ row, lane }) =>
    row !== "front" || lane === null
      ? []
      : [[lane.path[2]![0], lane.path.length > 4 ? 0.4 : 0.9] as const],
  ),
});

export function groundLayers({ bounds, frontZ, ramps }: Ground, palette: FloorPalette): KitLayers {
  const kit = new Kit(palette);
  const { minX, maxX, minZ, maxZ } = bounds;
  const edge = frontZ ?? maxZ;
  slab(kit, [minX, maxX], [minZ, edge], false);
  rail(kit, [minX + 0.1, minZ + 0.08], maxX - minX - 0.2, true);
  rail(kit, [minX + 0.08, minZ + 0.1], edge - minZ - 0.2, false);
  if (frontZ !== null) {
    slab(kit, [minX, maxX], [frontZ + SEAM, maxZ], true);
    for (const [x, width] of ramps) {
      kit.box([width, 0.06, 0.7], "metal", [x, -0.05, frontZ + SEAM / 2], { layer: "ground" });
    }
  }
  return kit.merge();
}

/** The picture on every running screen. */
export function screenPicture(palette: FloorPalette): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const context = canvas.getContext("2d");
  const dark = palette.appearance === "dark";
  if (context !== null) {
    const bar = (x: number, y: number, width: number, colour: string, height = 8) => {
      context.fillStyle = colour;
      context.beginPath();
      context.roundRect(x, y, width, height, height / 2);
      context.fill();
    };
    context.fillStyle = dark ? "#1e2a33" : "#f4f9fd";
    context.fillRect(0, 0, 256, 160);
    context.fillStyle = dark ? "#16202a" : "#dcebf6";
    context.fillRect(0, 0, 70, 160);
    [44, 36, 48, 30, 40].forEach((width, line) => {
      bar(10, 14 + line * 18, width, dark ? "#5f7f96" : "#9dbdd3");
    });
    const text = dark ? "#7ea3bd" : "#8fb2ca";
    [120, 150, 96, 134].forEach((width, line) => {
      bar(86, 40 + line * 18, width, line === 1 ? palette.of("screen").getStyle() : text);
    });
    bar(86, 126, 152, dark ? "#2d3f4d" : "#cfe3f1", 20);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
