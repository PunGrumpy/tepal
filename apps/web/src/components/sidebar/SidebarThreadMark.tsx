import { SquareDashedIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { TopStatusIconName } from "./SidebarThreadRow";

const ARC = "rotate-45 rounded-full border-2 border-current border-e-transparent";
const SOLID = "rounded-full bg-current";
const RING = "rounded-full border-2 border-current";

// Solid waits on the user, a ring is a result to read, an open ring is still going.
const MARK_SHAPES: Record<TopStatusIconName, string> = {
  approval: SOLID,
  input: SOLID,
  action: SOLID,
  request: SOLID,
  failed: SOLID,
  done: RING,
  woke: RING,
  working: ARC,
  waiting: ARC,
  connection: "rounded-full border-2 border-dotted border-current",
};

/**
 * A thread row's project icon, with the thread's status as a mark on its corner. The row's
 * accessible name carries the status in words.
 */
export function SidebarThreadMark(props: {
  /** Null for a thread without a project. */
  children: ReactNode;
  status: { readonly icon: TopStatusIconName; readonly className: string } | null;
  dimmed: boolean;
  /** The group heading already shows the icon, so the row keeps only the mark in its place. */
  markOnly: boolean;
}) {
  const { status } = props;
  if (props.markOnly) {
    return (
      <span aria-hidden className="flex size-6 shrink-0 items-center justify-center">
        {status ? (
          <span className={cn("size-2", MARK_SHAPES[status.icon], status.className)} />
        ) : null}
      </span>
    );
  }
  return (
    <span aria-hidden className="relative size-6 shrink-0">
      <span
        className={cn(
          "flex size-full items-center justify-center",
          // Cut out rather than outlined, so the gap is right on every row background.
          status && "thread-mark-cutout",
          props.dimmed && "opacity-60 transition-opacity group-hover/sidebar-row:opacity-100",
        )}
      >
        {props.children ?? <SquareDashedIcon className="size-5 text-icon-muted" />}
      </span>
      {status ? (
        <span
          className={cn(
            "absolute top-[17px] left-[17px] size-2",
            MARK_SHAPES[status.icon],
            status.className,
          )}
        />
      ) : null}
    </span>
  );
}
