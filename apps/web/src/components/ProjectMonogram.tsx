import type { ProjectIconColor } from "@t3tools/contracts/project";
import type { ReactNode } from "react";
import { projectIconShapeClassName, projectIconTileClassName } from "../projectIconColors";
import type { ProjectShape } from "../projectIdentity";
import { cn } from "~/lib/utils";

// Strokes share the fill colour, so their width is what rounds a corner.
const SHAPES: Record<ProjectShape, ReactNode> = {
  circle: <circle cx="12" cy="12" r="11.5" strokeWidth="0" />,
  capsule: <rect x="0.5" y="3.5" width="23" height="17" rx="8.5" strokeWidth="0" />,
  hexagon: <path d="M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9z" strokeWidth="4.5" />,
  drop: (
    <path
      d="M12 2.5C14.5 6.5 19.5 9.9 19.5 14.5a7.5 7.5 0 0 1-15 0C4.5 9.9 9.5 6.5 12 2.5z"
      strokeWidth="2.5"
    />
  ),
  clover: (
    <path
      d="M7.3 7.3h9.4v9.4H7.3zM7.3 1.2a6.1 6.1 0 1 0 0 12.2 6.1 6.1 0 0 0 0-12.2zM16.7 1.2a6.1 6.1 0 1 0 0 12.2 6.1 6.1 0 0 0 0-12.2zM7.3 10.6a6.1 6.1 0 1 0 0 12.2 6.1 6.1 0 0 0 0-12.2zM16.7 10.6a6.1 6.1 0 1 0 0 12.2 6.1 6.1 0 0 0 0-12.2z"
      strokeWidth="0"
    />
  ),
  diamond: <path d="M12 3.8 20.2 12 12 20.2 3.8 12z" strokeWidth="6.5" />,
  dome: <path d="M3.5 19.5C3.5 10 7 4 12 4s8.5 6 8.5 15.5z" strokeWidth="4.5" />,
  egg: (
    <path d="M12 .7c5.2 0 9.5 7.3 9.5 13.2a9.5 9.4 0 0 1-19 0C2.5 8 6.8.7 12 .7z" strokeWidth="0" />
  ),
};

/** Where the letter sits so it looks centred in the shape's mass. */
const LETTER_BASELINE: Partial<Record<ProjectShape, string>> = {
  drop: "18.6",
  dome: "18",
  egg: "17.6",
};

function firstGrapheme(text: string): string {
  for (const { segment } of new Intl.Segmenter().segment(text)) return segment;
  return text;
}

/** A project's letters: one in its own shape when derived, up to all of them on a tile when chosen. */
export function ProjectMonogram({
  text,
  color,
  shape,
  className,
}: {
  readonly text: string;
  readonly color: ProjectIconColor;
  readonly shape?: ProjectShape | undefined;
  readonly className?: string | undefined;
}) {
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
          "size-full text-white select-none",
          shape === undefined &&
            cn("overflow-hidden rounded-[25%]", projectIconTileClassName(color)),
        )}
      >
        {shape === undefined ? null : (
          <g strokeLinejoin="round" className={projectIconShapeClassName(color)}>
            {SHAPES[shape]}
          </g>
        )}
        <text
          x="12"
          y={shape === undefined ? "15.9" : (LETTER_BASELINE[shape] ?? "16.6")}
          textAnchor="middle"
          fill="currentColor"
          className="font-sans"
          fontSize={shape === undefined ? "10.9" : "12.8"}
          fontWeight="700"
          textRendering="geometricPrecision"
        >
          {shape === undefined ? text : firstGrapheme(text)}
        </text>
      </svg>
    </span>
  );
}
