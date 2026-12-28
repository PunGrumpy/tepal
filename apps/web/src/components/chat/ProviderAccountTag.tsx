import type { ReactNode } from "react";

import {
  providerInstanceGlyphs,
  resolveProviderInstanceInitials,
} from "@t3tools/client-runtime/state/provider-instance-display";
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

type BadgeEntry = Pick<
  ProviderInstanceEntry,
  "instanceId" | "driverKind" | "displayName" | "accentColor" | "enabled" | "acpRegistryAgentId"
>;

/** One letter for an account: its first, or its last initial when a same-colored sibling has that. */
export function providerAccountBadgeLetter(
  entry: BadgeEntry,
  entries: ReadonlyArray<BadgeEntry>,
): string {
  const initials = (candidate: BadgeEntry) =>
    providerInstanceGlyphs(resolveProviderInstanceInitials(candidate, entries));
  const color = normalizeProviderAccentColor(entry.accentColor);
  const own = initials(entry);
  const taken = entries.some(
    (other) =>
      other.instanceId !== entry.instanceId &&
      other.driverKind === entry.driverKind &&
      normalizeProviderAccentColor(other.accentColor) === color &&
      initials(other)[0] === own[0],
  );
  // Marks above or below a Thai letter do not fit in the circle.
  return ((taken ? own.at(-1) : own[0]) ?? "").normalize("NFC").replace(/\p{Mn}/gu, "");
}

// The badge's 5.5px radius and a 1px gap, centered where the badge's own offsets put it.
const BADGE_NOTCH =
  "radial-gradient(circle 0.40625rem at calc(100% - 0.03125rem) calc(100% - 0.03125rem), transparent 97%, black)";

/**
 * Sets the account's letter on the lower right corner of its 14px logo, for rows too narrow for the
 * name. The logo is notched around the badge, so the gap shows whatever the row is painted with.
 */
export function ProviderAccountBadge(props: {
  readonly letter: string;
  readonly accentColor?: string | undefined;
  readonly children: ReactNode;
}) {
  const accent = normalizeProviderAccentColor(props.accentColor);
  return (
    <span className="relative inline-flex shrink-0">
      <span className="inline-flex" style={{ maskImage: BADGE_NOTCH }}>
        {props.children}
      </span>
      <span
        aria-hidden
        data-provider-account-badge
        className={cn(
          // Browsers round a baseline to a whole pixel. An 11px circle centers a 7px capital on one;
          // a 10px circle needs half a pixel. geometricPrecision frees the letter sideways.
          "absolute -right-1.25 -bottom-1.25 z-30 flex size-2.75 items-center justify-center rounded-full text-5xs font-bold [text-rendering:geometricPrecision]",
          accent ? "text-white" : "bg-muted-foreground text-background",
        )}
        // A fixed lightness keeps the white letter readable on any accent.
        style={accent ? { backgroundColor: `oklch(from ${accent} 0.5 c h)` } : undefined}
      >
        {props.letter}
      </span>
    </span>
  );
}
