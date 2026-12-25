import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import { cn } from "~/lib/utils";
import {
  normalizeProviderAccentColor,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";

/** Text in an account's accent color. A fixed lightness keeps any accent readable on the page. */
export function providerAccountTextStyle(accentColor: string | undefined) {
  const accent = normalizeProviderAccentColor(accentColor);
  return accent ? { color: `oklch(from ${accent} var(--tinted-text-lightness) c h)` } : undefined;
}

/**
 * Names the account behind a provider logo, in its accent color. The name is written out: initials
 * read as a code and collide ("Nipa" and "Nina"). It sits on the text side of the logo and never
 * between a logo and the edge it lines up on, so logos in a list share one column whether or not
 * their account needs a name.
 */
export function ProviderAccountTag(props: {
  readonly name: string;
  readonly accentColor?: string | undefined;
  readonly className?: string;
}) {
  const style = providerAccountTextStyle(props.accentColor);
  return (
    <span
      aria-hidden
      dir="auto"
      data-provider-account-tag
      className={cn(
        // Clipped sideways only, so Thai and Vietnamese marks above the line stay whole.
        "max-w-24 shrink-0 overflow-x-clip text-xs font-medium text-ellipsis whitespace-nowrap",
        !style && "text-muted-foreground",
        props.className,
      )}
      style={style}
      // Names the account in full on hover only when it is cut off.
      onPointerEnter={(event) => {
        const tag = event.currentTarget;
        tag.title = tag.scrollWidth > tag.clientWidth ? props.name : "";
      }}
    >
      {props.name}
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
      name={entry.displayName}
      accentColor={entry.accentColor}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}
