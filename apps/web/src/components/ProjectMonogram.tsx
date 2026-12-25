import type { ProjectIconColor } from "@t3tools/contracts/project";
import { projectIconTileClassName } from "../projectIconColors";
import { cn } from "~/lib/utils";

export function firstGrapheme(text: string): string {
  for (const { segment } of new Intl.Segmenter().segment(text)) return segment;
  return text;
}

export function ProjectMonogram({
  text,
  color,
  className,
}: {
  readonly text: string;
  readonly color: ProjectIconColor;
  readonly className?: string | undefined;
}) {
  const oneLetter = firstGrapheme(text) === text;
  // Wrap the mark to avoid menu/button SVG margin trimming.
  return (
    <span
      aria-hidden="true"
      data-slot="project-monogram"
      className={cn("inline-flex size-4 shrink-0 items-center justify-center", className)}
    >
      <svg
        viewBox="0 0 24 24"
        className={cn(
          "size-full overflow-hidden rounded-full text-white select-none",
          projectIconTileClassName(color),
        )}
      >
        <text
          x="12"
          y={oneLetter ? "16.6" : "15.9"}
          textAnchor="middle"
          fill="currentColor"
          className="font-sans"
          fontSize={oneLetter ? "12.8" : "10.9"}
          fontWeight="700"
          textRendering="geometricPrecision"
        >
          {text}
        </text>
      </svg>
    </span>
  );
}
