import type { ProjectIconColor } from "@t3tools/contracts/project";
import { projectIconTileClassName } from "../projectIconColors";
import { cn } from "~/lib/utils";

export function ProjectMonogram({
  text,
  color,
  className,
}: {
  readonly text: string;
  readonly color: ProjectIconColor;
  readonly className?: string | undefined;
}) {
  // Wrap the tile to avoid menu/button SVG margin trimming.
  return (
    <span
      aria-hidden="true"
      data-slot="project-monogram"
      className={cn("inline-flex size-4 shrink-0 items-center justify-center", className)}
    >
      <svg
        viewBox="0 0 16 16"
        className={cn(
          "size-full overflow-hidden rounded-[25%] text-white select-none",
          projectIconTileClassName(color),
        )}
      >
        <text
          x="8"
          y="10.6"
          textAnchor="middle"
          fill="currentColor"
          className="font-sans"
          fontSize="7.25"
          fontWeight="700"
          textRendering="geometricPrecision"
        >
          {text}
        </text>
      </svg>
    </span>
  );
}
