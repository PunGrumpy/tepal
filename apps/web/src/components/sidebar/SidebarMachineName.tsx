import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** A machine's icon and name. A name that does not fit whole leaves only the icon, never a scrap. */
export function SidebarMachineName(props: {
  label: string;
  kind: EnvironmentMachineKind;
  tooltipDisabled?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <SharedTooltipTrigger
      render={
        // The name wraps to a second line when it does not fit, and the height hides that line.
        // It has no height of its own, so the hidden line takes no room below the row.
        <span
          className={cn(
            "flex h-4 flex-wrap items-center gap-x-1 gap-y-3 overflow-hidden text-xs font-normal text-secondary-label",
            props.className,
          )}
        />
      }
      label={props.label}
      disabled={props.tooltipDisabled}
    >
      <EnvironmentMachineIcon
        aria-hidden
        kind={props.kind}
        className="h-4 w-3.5 shrink-0 text-icon-muted"
      />
      <span className="h-0 shrink-0 leading-0 whitespace-nowrap" dir={textDirection(props.label)}>
        {props.label}
      </span>
    </SharedTooltipTrigger>
  );
}
