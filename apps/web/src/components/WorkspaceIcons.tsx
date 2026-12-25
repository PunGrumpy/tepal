import { createLucideIcon } from "lucide-react";

export {
  PanelBottomIcon as TerminalDrawerIcon,
  PanelLeftIcon as SidebarPanelIcon,
  PanelRightIcon as RightPanelIcon,
} from "lucide-react";

export const ThreadDetailsIcon = createLucideIcon("thread-details", [
  ["rect", { x: "2", y: "4", width: "20", height: "16", rx: "3", key: "window" }],
  [
    "rect",
    {
      x: "12.5",
      y: "7.5",
      width: "5.5",
      height: "7",
      rx: "1.5",
      fill: "currentColor",
      stroke: "none",
      key: "card",
    },
  ],
]);

export const MachineWarningIcon = createLucideIcon("machine-warning", [
  ["rect", { x: "2", y: "3", width: "20", height: "14", rx: "3", key: "screen" }],
  ["path", { d: "M8 21h8M12 17v4", key: "stand" }],
  ["path", { d: "M12 6.7v3.6M12 13.3h.01", strokeWidth: "2.4", key: "mark" }],
]);
