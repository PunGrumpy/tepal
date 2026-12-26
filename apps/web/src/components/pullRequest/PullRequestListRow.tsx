import type {
  PullRequestActor,
  PullRequestMergeability,
  PullRequestState,
} from "@t3tools/contracts/pullRequest";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { RelativeTime } from "~/components/RelativeTime";

import { MiddleTruncate } from "../ui/middle-truncate";
import {
  PullRequestActorAvatar,
  PullRequestConflictGlyph,
  PullRequestStateGlyph,
} from "./pullRequestPresentation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const PULL_REQUEST_ROW_CLASS =
  "group/pr-row flex w-full items-center gap-2 rounded-lg py-1 pr-1 text-left";

export const PULL_REQUEST_PAGE_ROW_CLASS =
  "min-w-0 flex-1 cursor-pointer gap-3 rounded-xl px-3 py-2.5 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring";

export const PULL_REQUEST_ROW_NUMBER_CLASS =
  "shrink-0 font-mono text-xs tabular-nums text-muted-foreground";

export function PullRequestRowGlyph({
  state,
  isDraft,
  mergeability,
  baseBranch,
  below,
  className,
}: {
  state: PullRequestState;
  isDraft: boolean;
  mergeability?: PullRequestMergeability | undefined;
  baseBranch?: string | undefined;
  below?: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("flex w-4 shrink-0 flex-col items-center gap-0.5", className)}>
      <span className="relative inline-flex">
        <PullRequestStateGlyph state={state} isDraft={isDraft} />
        {/* Offset the wrapper to keep the badge-sized tooltip trigger anchored. */}
        <span className="absolute -right-1 -bottom-1 inline-flex">
          <PullRequestConflictGlyph
            state={state}
            isDraft={isDraft}
            {...(mergeability === undefined ? {} : { mergeability })}
            {...(baseBranch === undefined ? {} : { baseBranch })}
            className="size-3 fill-background [stroke-width:2.5]"
          />
        </span>
      </span>
      {below ? <span className="inline-flex text-2xs">{below}</span> : null}
    </span>
  );
}

export function PullRequestRowLines({
  number,
  title,
  status,
  signals,
  meta,
  metaClassName,
  updatedAt,
  wrapTitle = false,
}: {
  number: ReactNode;
  title: string;
  /** For a hover card, the one place left to read a title its row cuts. */
  wrapTitle?: boolean;
  status?: ReactNode;
  signals?: ReactNode;
  meta?: ReactNode;
  metaClassName?: string;
  updatedAt?: string | null | undefined;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className={cn("flex min-w-0 gap-1.5", wrapTitle ? "items-baseline" : "items-center")}>
        {number}
        <span
          className={cn("min-w-0 text-sm", wrapTitle ? "wrap-anywhere" : "truncate")}
          dir={textDirection(title)}
        >
          {title}
        </span>
        {signals ? (
          <span className="flex shrink-0 items-center gap-1 text-2xs">{signals}</span>
        ) : null}
        {status ? (
          <span className="ml-auto flex shrink-0 items-center gap-1.5 text-2xs">{status}</span>
        ) : null}
      </span>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1.5 overflow-hidden text-2xs text-muted-foreground",
          metaClassName,
        )}
      >
        {meta}
        {updatedAt ? (
          <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums">
            <RelativeTime timestamp={updatedAt} />
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** A row of the full-page lists: the title and its age, over who, where and what it waits on. */
export function PullRequestPageRowLines({
  number,
  title,
  signals,
  meta,
  metaClassName,
  stats,
  status,
  updatedAt,
}: {
  number: ReactNode;
  title: string;
  signals?: ReactNode;
  meta?: ReactNode;
  metaClassName?: string;
  stats?: ReactNode;
  /** What the pull request is waiting on. A narrow list gives it a line of its own. */
  status?: ReactNode;
  updatedAt?: string | null | undefined;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span
          className="min-w-0 truncate text-sm @max-md/issue-list:line-clamp-2 @max-md/issue-list:whitespace-normal @max-md/issue-list:wrap-anywhere @max-md/pr-list:line-clamp-2 @max-md/pr-list:whitespace-normal @max-md/pr-list:wrap-anywhere"
          dir={textDirection(title)}
        >
          {title}
        </span>
        {signals ? <span className="flex shrink-0 items-center gap-1">{signals}</span> : null}
        {updatedAt ? (
          <span className="ml-auto shrink-0 whitespace-nowrap pl-2 text-xs tabular-nums text-muted-foreground">
            <RelativeTime timestamp={updatedAt} />
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          "mt-0.5 flex min-w-0 items-center text-xs text-muted-foreground",
          status && "@max-md/pr-list:flex-wrap @max-md/pr-list:gap-y-1",
        )}
      >
        <span
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 overflow-hidden",
            status && "@max-md/pr-list:basis-full",
            metaClassName,
          )}
        >
          {number}
          {meta}
        </span>
        <span
          className={cn(
            "flex min-w-0 shrink-0 items-center gap-2.5 pl-2",
            status &&
              "max-w-3/5 @max-md/pr-list:max-w-none @max-md/pr-list:basis-full @max-md/pr-list:flex-row-reverse @max-md/pr-list:justify-between @max-md/pr-list:pl-0",
          )}
        >
          {stats}
          {status}
        </span>
      </span>
    </span>
  );
}

export function PullRequestRowAuthor({
  actor,
  className,
  labelClassName,
}: {
  actor: PullRequestActor | null;
  className?: string;
  labelClassName?: string;
}) {
  const login = actor?.login ?? "ghost";
  return (
    <SharedTooltipTrigger
      render={<span className={cn("inline-flex min-w-0 items-center gap-1", className)} />}
      label={actor?.name && actor.name !== login ? `${actor.name} (@${login})` : login}
    >
      <PullRequestActorAvatar actor={actor} className="size-3.5" />
      <span className={cn("truncate", labelClassName)}>{login}</span>
    </SharedTooltipTrigger>
  );
}

export function PullRequestRowBranches({ head, base }: { head: string; base: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1 font-mono">
      {/* Cap-aligned so the mono branches sit on the sans author's baseline. */}
      <MiddleTruncate value={head} variant="cap-aligned" />
      <span className="shrink-0 [text-box:trim-both_cap_alphabetic]">→</span>
      <MiddleTruncate value={base} variant="cap-aligned" className="max-w-[45%] shrink-0" />
    </span>
  );
}
