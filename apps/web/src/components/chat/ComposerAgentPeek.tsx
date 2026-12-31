import { cn } from "~/lib/utils";
import { AgentIcon, type AgentState } from "../AgentIcon";

/**
 * The agent's face behind the composer's top edge. It comes up while the thread works or asks,
 * acts out how the run ended, then goes back down. `idle` keeps it up before a thread starts.
 */
export function ComposerAgentPeek({ state }: { state: AgentState }) {
  const up = state === "idle" || state === "working" || state === "asking";
  return (
    <div
      aria-hidden
      data-composer-agent-peek={up ? "up" : "down"}
      // A banner, a question or the dictation pill already stands on this edge.
      className="pointer-events-none absolute bottom-full left-7 h-7 overflow-hidden px-px group-has-data-[composer-banner-surface=attached]/composer-stack:hidden group-has-data-[chat-composer-dictation-pill]/composer-stack:hidden"
    >
      <AgentIcon
        state={state}
        // The head alone, so the eyes sit in the part that shows.
        viewBox="1.5 2.5 21 19"
        strokeWidth={0.5}
        className={cn(
          "h-10 w-11 text-foreground transition-[translate] motion-reduce:duration-0 [&>rect]:fill-(--chat-composer-glass-surface) [&>rect]:stroke-(--chat-composer-contrast-outline)",
          up ? "translate-y-0 duration-200 ease-out" : "translate-y-full duration-150 ease-in",
          // The ending plays first: a smile or a sulk, seen only by a face that was up.
          (state === "done" || state === "failed") && "delay-2800",
        )}
      />
    </div>
  );
}
