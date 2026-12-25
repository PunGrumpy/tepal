import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts/project";
import { msg, type Msg } from "gt-react";

export const PROJECT_ICON_COLORS: ReadonlyArray<{
  readonly value: ProjectIconColor;
  readonly label: string | Msg;
  readonly className: string;
  readonly swatchClassName: string;
  /** One step further from the ground than `className`, so 9px initials stay readable on the tint. */
  readonly tileClassName: string;
  readonly tintClassName: string;
}> = [
  {
    value: "gray",
    label: msg({ context: "colour name, project icon colour" })`Gray`,
    className: "text-gray-600 dark:text-gray-400",
    swatchClassName: "bg-gray-500",
    tileClassName: "bg-gray-500/16 text-gray-700 dark:bg-gray-400/20 dark:text-gray-300",
    tintClassName: "before:bg-gray-500/8 dark:before:bg-gray-400/10",
  },
  {
    value: "red",
    label: msg({ context: "colour name, project icon colour" })`Red`,
    className: "text-red-600 dark:text-red-400",
    swatchClassName: "bg-red-500",
    tileClassName: "bg-red-500/16 text-red-700 dark:bg-red-400/20 dark:text-red-300",
    tintClassName: "before:bg-red-500/8 dark:before:bg-red-400/10",
  },
  {
    value: "orange",
    label: msg({ context: "colour name, project icon colour" })`Orange`,
    className: "text-orange-600 dark:text-orange-400",
    swatchClassName: "bg-orange-500",
    tileClassName: "bg-orange-500/16 text-orange-700 dark:bg-orange-400/20 dark:text-orange-300",
    tintClassName: "before:bg-orange-500/8 dark:before:bg-orange-400/10",
  },
  {
    value: "amber",
    label: msg({ context: "colour name, project icon colour" })`Amber`,
    className: "text-amber-600 dark:text-amber-400",
    swatchClassName: "bg-amber-500",
    tileClassName: "bg-amber-500/16 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300",
    tintClassName: "before:bg-amber-500/8 dark:before:bg-amber-400/10",
  },
  {
    value: "yellow",
    label: msg({ context: "colour name, project icon colour" })`Yellow`,
    className: "text-yellow-600 dark:text-yellow-400",
    swatchClassName: "bg-yellow-500",
    tileClassName: "bg-yellow-500/16 text-yellow-700 dark:bg-yellow-400/20 dark:text-yellow-300",
    tintClassName: "before:bg-yellow-500/8 dark:before:bg-yellow-400/10",
  },
  {
    value: "lime",
    label: msg({ context: "colour name, project icon colour" })`Lime`,
    className: "text-lime-600 dark:text-lime-400",
    swatchClassName: "bg-lime-500",
    tileClassName: "bg-lime-500/16 text-lime-700 dark:bg-lime-400/20 dark:text-lime-300",
    tintClassName: "before:bg-lime-500/8 dark:before:bg-lime-400/10",
  },
  {
    value: "green",
    label: msg({ context: "colour name, project icon colour" })`Green`,
    className: "text-green-600 dark:text-green-400",
    swatchClassName: "bg-green-500",
    tileClassName: "bg-green-500/16 text-green-700 dark:bg-green-400/20 dark:text-green-300",
    tintClassName: "before:bg-green-500/8 dark:before:bg-green-400/10",
  },
  {
    value: "emerald",
    label: msg({ context: "colour name, project icon colour" })`Emerald`,
    className: "text-emerald-600 dark:text-emerald-400",
    swatchClassName: "bg-emerald-500",
    tileClassName:
      "bg-emerald-500/16 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300",
    tintClassName: "before:bg-emerald-500/8 dark:before:bg-emerald-400/10",
  },
  {
    value: "teal",
    label: msg({ context: "colour name, project icon colour" })`Teal`,
    className: "text-teal-600 dark:text-teal-400",
    swatchClassName: "bg-teal-500",
    tileClassName: "bg-teal-500/16 text-teal-700 dark:bg-teal-400/20 dark:text-teal-300",
    tintClassName: "before:bg-teal-500/8 dark:before:bg-teal-400/10",
  },
  {
    value: "cyan",
    label: msg({ context: "colour name, project icon colour" })`Cyan`,
    className: "text-cyan-600 dark:text-cyan-400",
    swatchClassName: "bg-cyan-500",
    tileClassName: "bg-cyan-500/16 text-cyan-700 dark:bg-cyan-400/20 dark:text-cyan-300",
    tintClassName: "before:bg-cyan-500/8 dark:before:bg-cyan-400/10",
  },
  {
    value: "sky",
    label: msg({ context: "colour name, project icon colour" })`Sky`,
    className: "text-sky-600 dark:text-sky-400",
    swatchClassName: "bg-sky-500",
    tileClassName: "bg-sky-500/16 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300",
    tintClassName: "before:bg-sky-500/8 dark:before:bg-sky-400/10",
  },
  {
    value: "blue",
    label: msg({ context: "colour name, project icon colour" })`Blue`,
    className: "text-blue-600 dark:text-blue-400",
    swatchClassName: "bg-blue-500",
    tileClassName: "bg-blue-500/16 text-blue-700 dark:bg-blue-400/20 dark:text-blue-300",
    tintClassName: "before:bg-blue-500/8 dark:before:bg-blue-400/10",
  },
  {
    value: "indigo",
    label: msg({ context: "colour name, project icon colour" })`Indigo`,
    className: "text-indigo-600 dark:text-indigo-400",
    swatchClassName: "bg-indigo-500",
    tileClassName: "bg-indigo-500/16 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300",
    tintClassName: "before:bg-indigo-500/8 dark:before:bg-indigo-400/10",
  },
  {
    value: "violet",
    label: msg({ context: "colour name, project icon colour" })`Violet`,
    className: "text-violet-600 dark:text-violet-400",
    swatchClassName: "bg-violet-500",
    tileClassName: "bg-violet-500/16 text-violet-700 dark:bg-violet-400/20 dark:text-violet-300",
    tintClassName: "before:bg-violet-500/8 dark:before:bg-violet-400/10",
  },
  {
    value: "purple",
    label: msg({ context: "colour name, project icon colour" })`Purple`,
    className: "text-purple-600 dark:text-purple-400",
    swatchClassName: "bg-purple-500",
    tileClassName: "bg-purple-500/16 text-purple-700 dark:bg-purple-400/20 dark:text-purple-300",
    tintClassName: "before:bg-purple-500/8 dark:before:bg-purple-400/10",
  },
  {
    value: "fuchsia",
    label: msg({ context: "colour name, project icon colour" })`Fuchsia`,
    className: "text-fuchsia-600 dark:text-fuchsia-400",
    swatchClassName: "bg-fuchsia-500",
    tileClassName:
      "bg-fuchsia-500/16 text-fuchsia-700 dark:bg-fuchsia-400/20 dark:text-fuchsia-300",
    tintClassName: "before:bg-fuchsia-500/8 dark:before:bg-fuchsia-400/10",
  },
  {
    value: "pink",
    label: msg({ context: "colour name, project icon colour" })`Pink`,
    className: "text-pink-600 dark:text-pink-400",
    swatchClassName: "bg-pink-500",
    tileClassName: "bg-pink-500/16 text-pink-700 dark:bg-pink-400/20 dark:text-pink-300",
    tintClassName: "before:bg-pink-500/8 dark:before:bg-pink-400/10",
  },
  {
    value: "rose",
    label: msg({ context: "colour name, project icon colour" })`Rose`,
    className: "text-rose-600 dark:text-rose-400",
    swatchClassName: "bg-rose-500",
    tileClassName: "bg-rose-500/16 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300",
    tintClassName: "before:bg-rose-500/8 dark:before:bg-rose-400/10",
  },
];

const PROJECT_ICON_COLOR_CLASSES = Object.fromEntries(
  PROJECT_ICON_COLORS.map(({ value, className }) => [value, className]),
) as Record<ProjectIconColor, string>;

export function projectIconColorClassName(color: ProjectIconColor): string {
  return PROJECT_ICON_COLOR_CLASSES[color];
}

const PROJECT_ICON_TILE_CLASSES = Object.fromEntries(
  PROJECT_ICON_COLORS.map(({ value, tileClassName }) => [value, tileClassName]),
) as Record<ProjectIconColor, string>;

export function projectIconTileClassName(color: ProjectIconColor): string {
  return PROJECT_ICON_TILE_CLASSES[color];
}

const PROJECT_ICON_TINT_CLASSES = Object.fromEntries(
  PROJECT_ICON_COLORS.map(({ value, tintClassName }) => [value, tintClassName]),
) as Record<ProjectIconColor, string>;

export function projectIconTintClassName(color: ProjectIconColor): string {
  return PROJECT_ICON_TINT_CLASSES[color];
}

/** The color behind a group, or undefined for no icon or an emoji, which have no color. */
export function groupIconColor(
  icon: ProjectIconOverride | undefined,
): ProjectIconColor | undefined {
  return icon && icon.kind !== "emoji" ? icon.color : undefined;
}
