import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { mSource, msg } from "gt-react";
import { BotIcon, type LucideIcon } from "lucide-react";
import type { MessageResolver } from "../../i18n/messages";
import { cn } from "../../lib/utils";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

export function threadRelationshipStatusLabel(
  status: string | null,
  resolve: MessageResolver = mSource,
): string {
  switch (status) {
    case "preparing":
    case "starting":
      return resolve(msg({ context: "agent status" })`Starting`);
    case "running":
    case "in_progress":
      return resolve(msg({ context: "agent status" })`Running`);
    case "pending":
    case "queued":
      return resolve(msg({ context: "agent status" })`Queued`);
    case "waiting":
    case "blocked":
      return resolve(msg({ context: "agent status" })`Waiting`);
    case "completed":
      return resolve(msg({ context: "agent status" })`Done`);
    case "failed":
    case "error":
      return resolve(msg({ context: "agent status" })`Failed`);
    case "cancelled":
    case "interrupted":
      return resolve(msg({ context: "agent status" })`Stopped`);
    case "rolled_back":
      return resolve(msg({ context: "agent status" })`Reverted`);
    case "resolved_native":
      return resolve(msg({ context: "agent status" })`Resolved (native)`);
    case "resolved_portable":
      return resolve(msg({ context: "agent status" })`Resolved (portable)`);
    case "consumed":
      return resolve(msg({ context: "agent status" })`Consumed`);
    case "superseded":
      return resolve(msg({ context: "agent status" })`Superseded`);
    case "idle":
      return resolve(msg({ context: "agent status" })`Idle`);
    default:
      return resolve(msg({ context: "agent status" })`Unknown`);
  }
}

export function ThreadRelationshipIcon({
  driver,
  provider,
  providerEntries = [],
  status,
  fallbackIcon: FallbackIcon = BotIcon,
}: {
  driver?: ProviderDriverKind | undefined;
  provider?: ServerProvider | undefined;
  providerEntries?: ReadonlyArray<ProviderInstanceEntry>;
  /** Null draws no dot, for a row that has no status or already prints it as a word. */
  status: string | null;
  fallbackIcon?: LucideIcon;
}) {
  const iconClassName = "size-4 shrink-0 text-muted-foreground";
  const entry = driver
    ? providerEntries.find((candidate) => candidate.instanceId === provider?.instanceId)
    : undefined;
  return (
    <span className="relative inline-flex h-4 min-w-4 shrink-0 items-center justify-center">
      {driver ? (
        <ProviderInstanceIcon
          driverKind={driver}
          displayName={entry?.displayName ?? provider?.displayName ?? driver}
          acpRegistryAgentId={entry?.acpRegistryAgentId}
          acpRegistryIconUrl={entry?.acpRegistryIconUrl ?? provider?.iconUrl}
          size="compact"
          iconClassName={iconClassName}
          className="z-auto"
        />
      ) : (
        <FallbackIcon className={iconClassName} />
      )}
      {status === null ? null : (
        <span
          className={cn(
            "absolute -bottom-1 left-3 size-2 rounded-full border-2 border-card",
            status === "running" ||
              status === "in_progress" ||
              status === "pending" ||
              status === "waiting"
              ? "bg-info"
              : status === "failed" || status === "error"
                ? "bg-destructive"
                : status === "completed"
                  ? "bg-success"
                  : "bg-muted-foreground/45",
          )}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
