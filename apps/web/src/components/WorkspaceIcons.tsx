import { createLucideIcon } from "lucide-react";

// The filled part marks which side of the window the control opens.
const WINDOW = { x: "2.5", y: "4", width: "19", height: "16", rx: "3.5", key: "window" };
const FILLED = { fill: "currentColor", stroke: "none" };

export const SidebarPanelIcon = createLucideIcon("sidebar-panel", [
  ["rect", WINDOW],
  [
    "path",
    { d: "M6 4h3.5v16H6a3.5 3.5 0 0 1-3.5-3.5v-9A3.5 3.5 0 0 1 6 4z", ...FILLED, key: "side" },
  ],
]);

export const RightPanelIcon = createLucideIcon("right-panel", [
  ["rect", WINDOW],
  [
    "path",
    { d: "M14.5 4H18a3.5 3.5 0 0 1 3.5 3.5v9A3.5 3.5 0 0 1 18 20h-3.5z", ...FILLED, key: "side" },
  ],
]);

export const TerminalDrawerIcon = createLucideIcon("terminal-drawer", [
  ["rect", WINDOW],
  [
    "path",
    { d: "M2.5 14h19v2.5A3.5 3.5 0 0 1 18 20H6a3.5 3.5 0 0 1-3.5-3.5z", ...FILLED, key: "drawer" },
  ],
]);

export const ThreadDetailsIcon = createLucideIcon("thread-details", [
  ["rect", WINDOW],
  ["rect", { x: "12.5", y: "7.5", width: "5.5", height: "7", rx: "1.5", ...FILLED, key: "card" }],
]);
