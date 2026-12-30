import type { ServerProcessSignal } from "@t3tools/contracts/server";
import { T, useGT, Var } from "gt-react";

import { InlineButton } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

// Reaches past the short word, so a stray click can't land on the other signal's edge.
const SIGNAL_BUTTON_CLASS =
  "relative after:absolute after:-inset-x-0.5 after:-inset-y-1 after:content-['']";

const SIGNAL_SHORT_NAMES = { SIGINT: "INT", SIGKILL: "KILL" } as const;

export function ProcessSignalActions({
  disabled,
  onSignal,
}: {
  disabled: boolean;
  onSignal: (signal: ServerProcessSignal) => void;
}) {
  const gt = useGT();
  return (
    <div className="flex items-center justify-end gap-1.5">
      <SharedTooltipTrigger
        render={
          <InlineButton
            disabled={disabled}
            aria-label={gt`Send ${{ signal: "SIGINT" }}`}
            tone="muted"
            className={SIGNAL_BUTTON_CLASS}
            onClick={() => onSignal("SIGINT")}
          >
            {SIGNAL_SHORT_NAMES.SIGINT}
          </InlineButton>
        }
        label={
          <>
            <T>
              Send <Var>{"SIGINT"}</Var>
            </T>
          </>
        }
      />
      <SharedTooltipTrigger
        render={
          <InlineButton
            disabled={disabled}
            aria-label={gt`Send ${{ signal: "SIGKILL" }}`}
            tone="destructive"
            className={SIGNAL_BUTTON_CLASS}
            onClick={() => onSignal("SIGKILL")}
          >
            {SIGNAL_SHORT_NAMES.SIGKILL}
          </InlineButton>
        }
        label={
          <>
            <T>
              Send <Var>{"SIGKILL"}</Var>
            </T>
          </>
        }
      />
    </div>
  );
}
