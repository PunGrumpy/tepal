// Icons follow the few Grok Bot shows: a plain line, with one part solid where that part says what the icon is (the
// side a panel opens on, the head of a microphone). Vite resolves "lucide-react" to this file, so every import gets
// them, and any icon not listed here stays lucide's own.
import type { IconNode } from "lucide-react";
import { createLucideIcon } from "lucide-react/dist/esm/lucide-react.js";
import { __iconNode as archiveNode } from "lucide-react/dist/esm/icons/archive.js";
import { __iconNode as archiveXNode } from "lucide-react/dist/esm/icons/archive-x.js";
import { __iconNode as blocksNode } from "lucide-react/dist/esm/icons/blocks.js";
import { __iconNode as cameraNode } from "lucide-react/dist/esm/icons/camera.js";
import { __iconNode as circleStopNode } from "lucide-react/dist/esm/icons/circle-stop.js";
import { __iconNode as clipboardCopyNode } from "lucide-react/dist/esm/icons/clipboard-copy.js";
import { __iconNode as cpuNode } from "lucide-react/dist/esm/icons/cpu.js";
import { __iconNode as eyeNode } from "lucide-react/dist/esm/icons/eye.js";
import { __iconNode as folderGitNode } from "lucide-react/dist/esm/icons/folder-git.js";
import { __iconNode as folderGit2Node } from "lucide-react/dist/esm/icons/folder-git-2.js";
import { __iconNode as gitBranchNode } from "lucide-react/dist/esm/icons/git-branch.js";
import { __iconNode as gitBranchPlusNode } from "lucide-react/dist/esm/icons/git-branch-plus.js";
import { __iconNode as gitCommitHorizontalNode } from "lucide-react/dist/esm/icons/git-commit-horizontal.js";
import { __iconNode as gitForkNode } from "lucide-react/dist/esm/icons/git-fork.js";
import { __iconNode as gitMergeNode } from "lucide-react/dist/esm/icons/git-merge.js";
import { __iconNode as gitPullRequestArrowNode } from "lucide-react/dist/esm/icons/git-pull-request-arrow.js";
import { __iconNode as gitPullRequestClosedNode } from "lucide-react/dist/esm/icons/git-pull-request-closed.js";
import { __iconNode as gitPullRequestDraftNode } from "lucide-react/dist/esm/icons/git-pull-request-draft.js";
import { __iconNode as imageNode } from "lucide-react/dist/esm/icons/image.js";
import { __iconNode as layersNode } from "lucide-react/dist/esm/icons/layers.js";
import { __iconNode as layoutGridNode } from "lucide-react/dist/esm/icons/layout-grid.js";
import { __iconNode as lockNode } from "lucide-react/dist/esm/icons/lock.js";
import { __iconNode as lockOpenNode } from "lucide-react/dist/esm/icons/lock-open.js";
import { __iconNode as micNode } from "lucide-react/dist/esm/icons/mic.js";
import { __iconNode as monitorSmartphoneNode } from "lucide-react/dist/esm/icons/monitor-smartphone.js";
import { __iconNode as pauseNode } from "lucide-react/dist/esm/icons/pause.js";
import { __iconNode as pictureInPicture2Node } from "lucide-react/dist/esm/icons/picture-in-picture-2.js";
import { __iconNode as playNode } from "lucide-react/dist/esm/icons/play.js";
import { __iconNode as radioTowerNode } from "lucide-react/dist/esm/icons/radio-tower.js";
import { __iconNode as routeNode } from "lucide-react/dist/esm/icons/route.js";
import { __iconNode as settings2Node } from "lucide-react/dist/esm/icons/settings-2.js";
import { __iconNode as squarePenNode } from "lucide-react/dist/esm/icons/square-pen.js";
import { __iconNode as targetNode } from "lucide-react/dist/esm/icons/target.js";
import { __iconNode as userLockNode } from "lucide-react/dist/esm/icons/user-lock.js";
import { __iconNode as volume2Node } from "lucide-react/dist/esm/icons/volume-2.js";
import { __iconNode as volumeXNode } from "lucide-react/dist/esm/icons/volume-x.js";
import { __iconNode as workflowNode } from "lucide-react/dist/esm/icons/workflow.js";
import { __iconNode as calendarNode } from "lucide-react/dist/esm/icons/calendar.js";
import { __iconNode as calendarClockNode } from "lucide-react/dist/esm/icons/calendar-clock.js";
import { __iconNode as flaskConicalNode } from "lucide-react/dist/esm/icons/flask-conical.js";
import { __iconNode as circleDotNode } from "lucide-react/dist/esm/icons/circle-dot.js";
import { __iconNode as chartNoAxesColumnNode } from "lucide-react/dist/esm/icons/chart-no-axes-column.js";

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

// Lucide draws these without a closed shape to fill.
const SOLID = { fill: "currentColor", stroke: "none" };

function added(name: string, node: IconNode, d: string) {
  return createLucideIcon(name, [...node, ["path", { d, ...SOLID, key: "solid" }]]);
}

const WINDOW: IconNode = [
  ["rect", { x: "2", y: "4", width: "20", height: "16", rx: "3", key: "window" }],
];

export const PanelLeft = /* @__PURE__ */ added(
  "panel-left",
  WINDOW,
  "M5 4h4.5v16H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z",
);
export { PanelLeft as PanelLeftIcon };
export const PanelRight = /* @__PURE__ */ added(
  "panel-right",
  WINDOW,
  "M14.5 4H19a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-4.5z",
);
export { PanelRight as PanelRightIcon };
export const PanelBottom = /* @__PURE__ */ added(
  "panel-bottom",
  WINDOW,
  "M2 14h20v3a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z",
);
export { PanelBottom as PanelBottomIcon };
export const Calendar = /* @__PURE__ */ added(
  "calendar",
  calendarNode,
  "M5 4h14a2 2 0 0 1 2 2v4H3V6a2 2 0 0 1 2-2z",
);
export { Calendar as CalendarIcon };
export const CalendarClock = /* @__PURE__ */ added(
  "calendar-clock",
  calendarClockNode,
  "M5 4h14a2 2 0 0 1 2 2v2.2a8 8 0 0 0-9 1.8H3V6a2 2 0 0 1 2-2z",
);
export { CalendarClock as CalendarClockIcon };
export const FlaskConical = /* @__PURE__ */ added(
  "flask-conical",
  flaskConicalNode,
  "M6.45 15h11.1l2.2 4.04A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96z",
);
export { FlaskConical as FlaskConicalIcon };
export const CircleDot = /* @__PURE__ */ added(
  "circle-dot",
  circleDotNode,
  "M12 8.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7z",
);
export { CircleDot as CircleDotIcon };
export const Archive = /* @__PURE__ */ accent("archive", archiveNode, [0]);
export { Archive as ArchiveIcon };
export const ArchiveX = /* @__PURE__ */ accent("archive-x", archiveXNode, [0]);
export { ArchiveX as ArchiveXIcon };
export const Blocks = /* @__PURE__ */ accent("blocks", blocksNode, [1]);
export { Blocks as BlocksIcon };
export const Camera = /* @__PURE__ */ accent("camera", cameraNode, [1]);
export { Camera as CameraIcon };
export const CircleStop = /* @__PURE__ */ accent("circle-stop", circleStopNode, [1]);
export { CircleStop as CircleStopIcon, CircleStop as StopCircle, CircleStop as StopCircleIcon };
export const ClipboardCopy = /* @__PURE__ */ accent("clipboard-copy", clipboardCopyNode, [0]);
export { ClipboardCopy as ClipboardCopyIcon };
export const Cpu = /* @__PURE__ */ accent("cpu", cpuNode, [13]);
export { Cpu as CpuIcon };
export const Eye = /* @__PURE__ */ accent("eye", eyeNode, [1]);
export { Eye as EyeIcon };
export const FolderGit = /* @__PURE__ */ accent("folder-git", folderGitNode, [0]);
export { FolderGit as FolderGitIcon };
export const FolderGit2 = /* @__PURE__ */ accent("folder-git-2", folderGit2Node, [2, 3]);
export { FolderGit2 as FolderGit2Icon };
export const GitBranch = /* @__PURE__ */ accent("git-branch", gitBranchNode, [1, 2]);
export { GitBranch as GitBranchIcon };
export const GitBranchPlus = /* @__PURE__ */ accent("git-branch-plus", gitBranchPlusNode, [1, 2]);
export { GitBranchPlus as GitBranchPlusIcon };
export const GitCommit = /* @__PURE__ */ accent(
  "git-commit-horizontal",
  gitCommitHorizontalNode,
  [0],
);
export {
  GitCommit as GitCommitIcon,
  GitCommit as GitCommitHorizontal,
  GitCommit as GitCommitHorizontalIcon,
};
export const GitFork = /* @__PURE__ */ accent("git-fork", gitForkNode, [0, 1, 2]);
export { GitFork as GitForkIcon };
export const GitMerge = /* @__PURE__ */ accent("git-merge", gitMergeNode, [0, 1]);
export { GitMerge as GitMergeIcon };
export const GitPullRequestArrow = /* @__PURE__ */ accent(
  "git-pull-request-arrow",
  gitPullRequestArrowNode,
  [0, 2],
);
export { GitPullRequestArrow as GitPullRequestArrowIcon };
export const GitPullRequestClosed = /* @__PURE__ */ accent(
  "git-pull-request-closed",
  gitPullRequestClosedNode,
  [0, 5],
);
export { GitPullRequestClosed as GitPullRequestClosedIcon };
export const GitPullRequestDraft = /* @__PURE__ */ accent(
  "git-pull-request-draft",
  gitPullRequestDraftNode,
  [0, 1],
);
export { GitPullRequestDraft as GitPullRequestDraftIcon };
export const Image = /* @__PURE__ */ accent("image", imageNode, [1]);
export { Image as ImageIcon };
export const Layers = /* @__PURE__ */ accent("layers", layersNode, [0]);
export { Layers as LayersIcon, Layers as Layers3, Layers as Layers3Icon };
export const LayoutGrid = /* @__PURE__ */ accent("layout-grid", layoutGridNode, [0]);
export { LayoutGrid as LayoutGridIcon };
export const Lock = /* @__PURE__ */ accent("lock", lockNode, [0]);
export { Lock as LockIcon };
export const LockOpen = /* @__PURE__ */ accent("lock-open", lockOpenNode, [0]);
export { LockOpen as LockOpenIcon, LockOpen as Unlock, LockOpen as UnlockIcon };
export const Mic = /* @__PURE__ */ accent("mic", micNode, [2]);
export { Mic as MicIcon };
export const MonitorSmartphone = /* @__PURE__ */ accent(
  "monitor-smartphone",
  monitorSmartphoneNode,
  [3],
);
export { MonitorSmartphone as MonitorSmartphoneIcon };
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
export const Route = /* @__PURE__ */ accent("route", routeNode, [0, 2]);
export { Route as RouteIcon };
export const Settings2 = /* @__PURE__ */ accent("settings-2", settings2Node, [2, 3]);
export { Settings2 as Settings2Icon };
export const SquarePen = /* @__PURE__ */ accent("square-pen", squarePenNode, [1]);
export {
  SquarePen as SquarePenIcon,
  SquarePen as Edit,
  SquarePen as EditIcon,
  SquarePen as PenBox,
  SquarePen as PenBoxIcon,
  SquarePen as PenSquare,
  SquarePen as PenSquareIcon,
};
export const Target = /* @__PURE__ */ accent("target", targetNode, [2]);
export { Target as TargetIcon };
export const UserLock = /* @__PURE__ */ accent("user-lock", userLockNode, [3]);
export { UserLock as UserLockIcon };
export const Volume2 = /* @__PURE__ */ accent("volume-2", volume2Node, [0]);
export { Volume2 as Volume2Icon };
export const VolumeX = /* @__PURE__ */ accent("volume-x", volumeXNode, [0]);
export { VolumeX as VolumeXIcon };
export const Workflow = /* @__PURE__ */ accent("workflow", workflowNode, [0]);
export { Workflow as WorkflowIcon };
// Three bare strokes read thinner than an outlined shape, so the bars are heavier.
export const ChartNoAxesColumn = /* @__PURE__ */ createLucideIcon(
  "chart-no-axes-column",
  chartNoAxesColumnNode.map(([tag, attrs]) => [tag, { ...attrs, strokeWidth: "3.5" }]),
);
export {
  ChartNoAxesColumn as ChartNoAxesColumnIcon,
  ChartNoAxesColumn as BarChart2,
  ChartNoAxesColumn as BarChart2Icon,
};
