import { createLucideIcon } from "lucide-react";

export {
  PanelBottomIcon as TerminalDrawerIcon,
  PanelLeftIcon as SidebarPanelIcon,
  PanelRightIcon as RightPanelIcon,
} from "lucide-react";

export const ThreadDetailsIcon = createLucideIcon("thread-details", [
  ["rect", { x: "2.5", y: "4", width: "19", height: "16", rx: "3.5", key: "window" }],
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
