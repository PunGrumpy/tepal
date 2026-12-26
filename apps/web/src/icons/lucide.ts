// Icons follow what Linear and Vercel have in common: a plain line, 1.5px at 16px (the width is set in index.css), and
// few parts. A solid part is either a control you press (play, pause, stop) or a small mark inside an outline, never a
// whole side of an icon, so no icon in a list looks heavier than the ones beside it. Vite resolves "lucide-react" to
// this file, so every import gets these, and any icon not listed here stays lucide's own.
import type { IconNode } from "lucide-react";
import { createLucideIcon } from "lucide-react/dist/esm/lucide-react.js";
import { __iconNode as circleDotNode } from "lucide-react/dist/esm/icons/circle-dot.js";
import { __iconNode as circleStopNode } from "lucide-react/dist/esm/icons/circle-stop.js";
import { __iconNode as cpuNode } from "lucide-react/dist/esm/icons/cpu.js";
import { __iconNode as eyeNode } from "lucide-react/dist/esm/icons/eye.js";
import { __iconNode as pauseNode } from "lucide-react/dist/esm/icons/pause.js";
import { __iconNode as pictureInPicture2Node } from "lucide-react/dist/esm/icons/picture-in-picture-2.js";
import { __iconNode as playNode } from "lucide-react/dist/esm/icons/play.js";
import { __iconNode as radioTowerNode } from "lucide-react/dist/esm/icons/radio-tower.js";
import { __iconNode as targetNode } from "lucide-react/dist/esm/icons/target.js";
import { __iconNode as trashNode } from "lucide-react/dist/esm/icons/trash.js";

export * from "lucide-react/dist/esm/lucide-react.js";

function accent(name: string, node: IconNode, solid: ReadonlyArray<number>) {
  return createLucideIcon(
    name,
    node.map(([tag, attrs], index) => [
      tag,
      solid.includes(index) ? { ...attrs, fill: "currentColor" } : attrs,
    ]),
  );
}

const SOLID = { fill: "currentColor", stroke: "none" };

function framed(name: string, ...inside: IconNode) {
  return createLucideIcon(name, [
    ["rect", { x: "2", y: "4", width: "20", height: "16", rx: "4", key: "frame" }],
    ...inside,
  ]);
}

// The Agent icon from Vercel's dashboard, as Vercel draws it. Vercel names no licence for it, so settle that before
// publishing a build.
export const Bot = /* @__PURE__ */ createLucideIcon("bot", [
  [
    "path",
    {
      d: "M13.76 1.01A2.5 2.5 0 0 1 16 3.5v9a2.5 2.5 0 0 1-2.5 2.5h-11a2.5 2.5 0 0 1-2.49-2.24L0 12.5v-9c0-1.3.98-2.36 2.24-2.49L2.5 1h11zM1.5 12.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V5h-13zm5.25-5.57v4.01h-1.5V6.92zm4 4h-1.5v-4h1.5zm-9-8.43a.25.25 0 0 0-.25.25v1c0 .14.11.25.25.25H3V2.5zM4 2.5V4h1.5V2.5zm2.5 0V4h1.25c.14 0 .25-.11.25-.25v-1a.25.25 0 0 0-.25-.25z",
      transform: "scale(1.5)",
      ...SOLID,
      key: "agent",
    },
  ],
]);
export { Bot as BotIcon };
export const PanelLeft = /* @__PURE__ */ framed("panel-left", [
  "path",
  { d: "M7.5 9v6", key: "side" },
]);
export { PanelLeft as PanelLeftIcon };
export const PanelRight = /* @__PURE__ */ framed("panel-right", [
  "path",
  { d: "M16.5 9v6", key: "side" },
]);
export { PanelRight as PanelRightIcon };
export const PanelBottom = /* @__PURE__ */ framed("panel-bottom", [
  "path",
  { d: "M8 15h8", key: "side" },
]);
export { PanelBottom as PanelBottomIcon };
// Lucide draws eight keys, which run together at 16px.
export const Keyboard = /* @__PURE__ */ framed(
  "keyboard",
  ["path", { d: "M7 9.5h.01M12 9.5h.01M17 9.5h.01M7 14.5h.01M17 14.5h.01", key: "keys" }],
  ["path", { d: "M11 14.5h2", key: "space" }],
);
export { Keyboard as KeyboardIcon };
export const Palette = /* @__PURE__ */ createLucideIcon("palette", [
  [
    "path",
    {
      d: "M12 2.5a9.5 9.5 0 0 0 0 19c1.4 0 2.2-1 2.2-2.1 0-1.4-1-1.8-1-3 0-1.1.9-1.9 2-1.9h2.6a3.7 3.7 0 0 0 3.7-3.7c0-4.7-4.3-8.3-9.5-8.3z",
      key: "board",
    },
  ],
  ["circle", { cx: "7.6", cy: "12.2", r: "1.6", ...SOLID, key: "left" }],
  ["circle", { cx: "11", cy: "7.6", r: "1.6", ...SOLID, key: "top" }],
  ["circle", { cx: "16.2", cy: "9", r: "1.6", ...SOLID, key: "right" }],
]);
export { Palette as PaletteIcon };
export const FolderTree = /* @__PURE__ */ createLucideIcon("folder-tree", [
  ["path", { d: "M4 3v12a3 3 0 0 0 3 3h4M4 7h7", key: "trunk" }],
  ["rect", { x: "11", y: "3.5", width: "10", height: "7", rx: "2", key: "first" }],
  ["rect", { x: "11", y: "14.5", width: "10", height: "7", rx: "2", key: "second" }],
]);
export { FolderTree as FolderTreeIcon };
export const MessageSquareText = /* @__PURE__ */ createLucideIcon("message-square-text", [
  [
    "path",
    {
      d: "M22 17a2 2 0 0 1-2 2H6.8a2 2 0 0 0-1.4.6l-2.2 2.2A.7.7 0 0 1 2 21.3V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
      key: "bubble",
    },
  ],
  ["path", { d: "M7.5 8.5h9M7.5 13.25h5", key: "text" }],
]);
export { MessageSquareText as MessageSquareTextIcon };
export const CalendarClock = /* @__PURE__ */ createLucideIcon("calendar-clock", [
  ["path", { d: "M21 9.5V8a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v9a4 4 0 0 0 4 4h2.5", key: "page" }],
  ["path", { d: "M8 2v4M16 2v4M3 9.75h18", key: "head" }],
  [
    "path",
    {
      d: "M17.25 12a5.5 5.5 0 1 1 0 11a5.5 5.5 0 0 1 0-11zM16.5 14.5v3.6h3.2v-1.5H18v-2.1z",
      fillRule: "evenodd",
      ...SOLID,
      key: "clock",
    },
  ],
]);
export { CalendarClock as CalendarClockIcon };
// The dot keeps GitHub's proportion: that mark is what people know as an issue, and a larger dot reads as record.
export const CircleDot = /* @__PURE__ */ createLucideIcon("circle-dot", [
  ...circleDotNode.slice(0, 1),
  ["circle", { cx: "12", cy: "12", r: "2.25", ...SOLID, key: "dot" }],
]);
export { CircleDot as CircleDotIcon };
export const CircleStop = /* @__PURE__ */ accent("circle-stop", circleStopNode, [1]);
export { CircleStop as CircleStopIcon, CircleStop as StopCircle, CircleStop as StopCircleIcon };
export const Cpu = /* @__PURE__ */ createLucideIcon("cpu", [
  ...cpuNode.slice(0, 13),
  ["rect", { x: "9.5", y: "9.5", width: "5", height: "5", rx: "1", ...SOLID, key: "core" }],
]);
export { Cpu as CpuIcon };
export const Eye = /* @__PURE__ */ accent("eye", eyeNode, [1]);
export { Eye as EyeIcon };
export const Pause = /* @__PURE__ */ accent("pause", pauseNode, [0, 1]);
export { Pause as PauseIcon };
export const PictureInPicture2 = /* @__PURE__ */ accent(
  "picture-in-picture-2",
  pictureInPicture2Node,
  [1],
);
export { PictureInPicture2 as PictureInPicture2Icon };
export const Play = /* @__PURE__ */ accent("play", playNode, [0]);
export { Play as PlayIcon };
export const RadioTower = /* @__PURE__ */ accent("radio-tower", radioTowerNode, [2]);
export { RadioTower as RadioTowerIcon };
export const Target = /* @__PURE__ */ accent("target", targetNode, [2]);
export { Target as TargetIcon };
// Lucide's pencil is an outline as heavy as its box, which closes up at 16px.
export const SquarePen = /* @__PURE__ */ createLucideIcon("square-pen", [
  ["path", { d: "M12 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4v-5", key: "box" }],
  [
    "path",
    {
      d: "M19.2 2.7a1.5 1.5 0 0 1 2.1 2.1L12.6 13.7c-.2.2-.4.3-.6.4l-2.6 1c-.3.1-.6-.2-.5-.5l1-2.6c.1-.2.2-.4.4-.6z",
      ...SOLID,
      key: "pencil",
    },
  ],
]);
export {
  SquarePen as SquarePenIcon,
  SquarePen as Edit,
  SquarePen as EditIcon,
  SquarePen as PenBox,
  SquarePen as PenBoxIcon,
  SquarePen as PenSquare,
  SquarePen as PenSquareIcon,
};
// The track runs on past both knobs, so it reads as a slider instead of two loose rings.
export const Settings2 = /* @__PURE__ */ createLucideIcon("settings-2", [
  ["path", { d: "M2.5 7H6M12 7h9.5M2.5 17H12M18 17h3.5", key: "tracks" }],
  ["circle", { cx: "9", cy: "7", r: "3", key: "first" }],
  ["circle", { cx: "15", cy: "17", r: "3", key: "second" }],
]);
export { Settings2 as Settings2Icon };
export const Trash2 = /* @__PURE__ */ createLucideIcon("trash-2", trashNode);
export { Trash2 as Trash2Icon };
export const ChartNoAxesColumn = /* @__PURE__ */ createLucideIcon("chart-no-axes-column", [
  ["path", { d: "M5 20v-5M12 20V4M19 20V10", strokeWidth: "3.25", key: "bars" }],
]);
export {
  ChartNoAxesColumn as ChartNoAxesColumnIcon,
  ChartNoAxesColumn as BarChart2,
  ChartNoAxesColumn as BarChart2Icon,
};
