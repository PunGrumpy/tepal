import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import { cn } from "~/lib/utils";
import {
  normalizeProviderAccentColor,
  resolveProviderInstanceInitials,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";

/**
 * Names the account behind a provider logo, in its accent color. It sits on the text side of the
 * logo and never between a logo and the edge it lines up on, so logos in a list share one column
 * whether or not their account needs a name.
 */
export function ProviderAccountTag(props: {
  readonly label: string;
  readonly accentColor?: string | undefined;
  readonly className?: string;
}) {
  const accentColor = normalizeProviderAccentColor(props.accentColor);
  return (
    <span
      aria-hidden
      data-provider-account-tag
      className={cn(
        "shrink-0 text-xs font-medium whitespace-nowrap",
        !accentColor && "text-muted-foreground",
        props.className,
      )}
      // A fixed lightness keeps any accent readable.
      style={
        accentColor ? { color: `oklch(from ${accentColor} var(--tinted-text-lightness) c h)` } : {}
      }
    >
      {props.label}
    </span>
  );
}

/** The tag for one of `entries`, or nothing when its logo alone already names it. */
export function ProviderInstanceAccountTag(props: {
  readonly instanceId: ProviderInstanceId | undefined;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly className?: string;
}) {
  const entry = props.entries.find((candidate) => candidate.instanceId === props.instanceId);
  if (entry === undefined || !shouldShowInstanceBadge(entry, props.entries)) return null;
  return (
    <ProviderAccountTag
      label={resolveProviderInstanceInitials(entry, props.entries)}
      accentColor={entry.accentColor}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}
