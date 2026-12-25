import { PROJECT_ICON_COLORS } from "./projectIconColors";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import { projectMonogram } from "@t3tools/shared/projectMonogram";

export interface ProjectIdentity {
  readonly monogram: string;
  readonly color: ProjectIconColor;
  readonly shape: ProjectShape;
}

export const PROJECT_SHAPES = [
  "circle",
  "hexagon",
  "capsule",
  "drop",
  "clover",
  "diamond",
  "dome",
  "egg",
] as const;
export type ProjectShape = (typeof PROJECT_SHAPES)[number];

function normalizeProjectName(projectName: string): string {
  return projectName.normalize("NFKC").trim();
}

function hashProjectName(projectName: string, multiplier: number, size: number): number {
  const seed = normalizeProjectName(projectName).toLocaleLowerCase("en-US") || "project";
  let index = 0;
  for (const glyph of seed) {
    index = (index * multiplier + (glyph.codePointAt(0) ?? 0)) % size;
  }
  return index;
}

function projectColor(projectName: string): ProjectIconColor {
  return (
    PROJECT_ICON_COLORS[hashProjectName(projectName, 31, PROJECT_ICON_COLORS.length)]?.value ??
    "blue"
  );
}

export function deriveProjectIdentity(projectName: string): ProjectIdentity {
  return {
    monogram: projectMonogram(projectName),
    color: projectColor(projectName),
    shape: PROJECT_SHAPES[hashProjectName(projectName, 5, PROJECT_SHAPES.length)] ?? "circle",
  };
}
