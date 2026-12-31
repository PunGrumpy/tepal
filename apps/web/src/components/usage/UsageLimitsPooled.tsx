import {
  CHATGPT_USAGE_URL,
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolMember,
  type LimitPoolWindow,
  paceOf,
  paceRemainingPercent,
  remainingPercent,
  usageLimitDisplayPercent,
  type ResetCreditChoice,
} from "@t3tools/shared/usageLimits";
import { T, useGT, useMessages, plural, part } from "gt-react";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { AlertTriangleIcon, ExternalLinkIcon, InfoIcon, TicketIcon } from "lucide-react";
import {
  createContext,
  Fragment,
  type ReactNode,
  type RefObject,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ensureLocalApi } from "../../localApi";
import { useClientSettings, usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import {
  deriveProviderInstanceEntries,
  sortProviderInstanceEntries,
} from "../../providerInstances";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { providerAccountTextStyle } from "../chat/ProviderAccountTag";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { RedactedSensitiveText } from "../settings/RedactedSensitiveText";
import { SettingsGroup } from "../settings/SettingsGroup";
import { Button } from "../ui/button";
import { OpenAI } from "../Icons";
import { Alert, AlertTitle } from "../ui/alert";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  LimitBarFill,
  PACE,
  PaceIcon,
  ResetCreditDialog,
  barColor,
  usePaceMark,
  useResetCredit,
} from "./UsageLimits";
import {
  collectExternalUsageLinks,
  collectLimitNotices,
  cursorUsageWindowDetails,
  formatDuration,
  formatResetsIn,
  resetCreditChoices,
} from "@t3tools/shared/usageLimitsCopy";

export function accountInitials(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local[0] ?? ""}${domain[0] ?? ""}`.toUpperCase() || "?";
}

function accountHue(email: string): number {
  let hash = 0;
  for (let index = 0; index < email.length; index += 1) {
    hash = (hash * 31 + email.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

export function AccountChip({ email }: { readonly email: string }) {
  const hue = accountHue(email);
  const gt = useGT();
  return (
    <span
      role="img"
      aria-label={gt`Account ${{ initials: accountInitials(email) }}`}
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-3xs leading-none font-semibold"
      style={{ backgroundColor: `oklch(0.85 0.08 ${hue})`, color: `oklch(0.35 0.1 ${hue})` }}
    >
      {accountInitials(email)}
    </span>
  );
}

type LimitPresentations = Parameters<typeof collectLimitAccounts>[0];

/** The model picker's name for the instance that names this account. */
function pickerName(account: LimitAccount, presentations: LimitPresentations) {
  if (!account.namedBy) return undefined;
  const { environmentId, instanceId } = account.namedBy;
  const entries = sortProviderInstanceEntries(
    deriveProviderInstanceEntries(presentations.get(environmentId)?.serverConfig?.providers ?? []),
  );
  return entries.find((candidate) => candidate.instanceId === instanceId)?.displayName;
}

function AccountAvatar({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.redeem) {
    return (
      <ProviderInstanceIcon
        driverKind={account.driver}
        displayName={
          account.displayName ??
          providerClients.get(account.driver)?.label ??
          String(account.driver)
        }
        indicatorBackground="var(--popover)"
        className={cn("size-5", className)}
        iconClassName="size-4 text-foreground/80"
      />
    );
  }
  return account.email ? <AccountChip email={account.email} /> : null;
}

function AccountName({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.displayName) return <span className={className}>{account.displayName}</span>;
  if (account.email) {
    return (
      <span className={cn("inline-flex min-w-0 items-center", className)}>
        <AccountChip email={account.email} />
      </span>
    );
  }
  return (
    <span className={className}>
      {providerClients.get(account.driver)?.label ?? String(account.driver)}
    </span>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-foreground tabular-nums">{children}</dd>
    </div>
  );
}

function AccountPopover({
  account,
  name,
  window,
  reset,
  now,
  redeem,
  onRedeem,
}: {
  readonly account: LimitAccount;
  readonly name: string | undefined;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly now: number;
  readonly redeem: ReturnType<typeof useResetCredit> | null;
  readonly onRedeem: (choice: ResetCreditChoice) => void;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  const remaining = remainingPercent(window);
  const displayed = usageLimitDisplayPercent(remaining, showUsed);
  const timeLeft = paceRemainingPercent(window, now);
  const pace = paceOf(window, now);
  const resetsIn = formatResetsIn(window, now, m, "in");
  const where =
    account.environments.length > 0
      ? account.environments.map((environment) => environment.label).join(", ")
      : account.sourceLabel;
  const choices =
    redeem && account.redeem && account.limits.resetCredits?.availableCount
      ? resetCreditChoices(account.limits.resetCredits, account.redeem.input, now, true, m)
      : [];
  return (
    <div className="flex w-72 max-w-[calc(100vw-3rem)] flex-col gap-2.5 text-xs">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <AccountAvatar account={account} />
          <span
            dir="auto"
            className="truncate"
            style={providerAccountTextStyle(account.accentColor)}
          >
            {name ??
              account.displayName ??
              providerClients.get(account.driver)?.label ??
              account.driver}
          </span>
        </span>
        {account.email ? (
          <RedactedSensitiveText
            value={account.email}
            ariaLabel={gt`Toggle account email visibility`}
            revealTooltip={gt`Click to reveal email`}
            hideTooltip={gt`Click to hide email`}
            className="w-fit"
          />
        ) : null}
      </div>
      <dl className="flex flex-col gap-1 border-t border-border/60 pt-2.5">
        {account.plan ? (
          <Row label={gt({ context: "subscription plan" })`Plan`}>{account.plan}</Row>
        ) : null}
        {where ? (
          <Row
            label={
              account.environments.length > 0
                ? gt`Signed in`
                : gt({ context: "signed in through a source" })`Via`
            }
          >
            {where}
          </Row>
        ) : null}
      </dl>
      <dl className="flex flex-col gap-1 border-t border-border/60 pt-2.5">
        <Row
          label={
            showUsed
              ? gt({ context: "consumed usage" })`Used`
              : gt({ context: "remaining usage" })`Left`
          }
        >
          {displayed}%
        </Row>
        {window.resetsAt ? (
          <Row label={gt({ context: "when the usage window resets" })`Resets`}>
            {formatUpcomingTimestamp(window.resetsAt, timestampFormat, now, undefined, m)}
            {resetsIn ? ` · ${resetsIn}` : ""}
          </Row>
        ) : null}
        {timeLeft !== null ? (
          <Row label={gt`Even pace`}>
            {showUsed
              ? gt`${{ elapsed: usageLimitDisplayPercent(timeLeft, true) }}% used by now`
              : gt`${{ timeLeft }}% left by now`}
            {pace ? (
              <span className="block text-muted-foreground">{m(PACE[pace].label)}</span>
            ) : null}
          </Row>
        ) : null}
        {reset && reset.restoresPercent > 0 ? (
          <Row label={gt({ context: "a reset credit restores part of the pool" })`Restores`}>
            {gt`+${{ percent: reset.restoresPercent }}% of pool`}
          </Row>
        ) : null}
      </dl>
      {choices.length > 0 && redeem ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5 text-muted-foreground">
          {choices.map((choice) => (
            <span key={choice.key} className="flex items-center gap-3">
              <span className="tabular-nums">{choice.summary}</span>
              {choice.availableCount > 0 ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={redeem.busyKey !== null || !redeem.canManageProviders}
                  className="ms-auto"
                  onClick={() => onRedeem(choice)}
                >
                  {redeem.busyKey === choice.key ? gt`Using…` : choice.actionLabel}
                </Button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Every account row on the page shares one popover. It opens on click, not hover: the rows are
 * stacked, so a hover popover would cover the next row before the pointer reached it. The payload
 * is the row it currently describes.
 */
type AccountPayload = Omit<Parameters<typeof AccountPopover>[0], "now" | "onRedeem" | "name">;
const AccountPopoverContext = createContext<ReturnType<
  typeof PopoverCreateHandle<AccountPayload>
> | null>(null);

function ActiveAccountPopover({
  handle,
  actions,
  payload,
  pools,
  presentations,
  now,
}: {
  readonly handle: ReturnType<typeof PopoverCreateHandle<AccountPayload>>;
  readonly actions: RefObject<PopoverPrimitive.Root.Actions | null>;
  readonly payload: AccountPayload;
  readonly pools: readonly LimitPool[];
  readonly presentations: LimitPresentations;
  readonly now: number;
}) {
  const available = pools.some((pool) =>
    displayLimitWindows(pool).some((window) =>
      window.members.some(
        (member) =>
          member.account.key === payload.account.key &&
          member.window.id === payload.window.id &&
          member.window.kind === payload.window.kind &&
          Boolean(member.account.redeem) === Boolean(payload.redeem),
      ),
    ),
  );
  // The trigger is gone, so the popup has nothing to anchor to: an exit transition would
  // slide it to the viewport origin. Unmount it outright, which also clears Base UI's
  // active-trigger bookkeeping so the row can open again when it comes back.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes the popover handle and unmounts the Base UI popup before paint when its trigger is gone
  useLayoutEffect(() => {
    if (available) return;
    handle.close();
    actions.current?.unmount();
  }, [available, handle, actions]);
  return (
    <PopoverPopup side="top" sideOffset={6}>
      <AccountPopover
        {...payload}
        name={pickerName(payload.account, presentations)}
        now={now}
        onRedeem={(choice) => {
          handle.close();
          payload.redeem?.confirm(choice);
        }}
      />
    </PopoverPopup>
  );
}

const LIMIT_ROW =
  "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-2.5 text-start text-sm @2xl/limits:grid-cols-[11rem_minmax(0,1fr)_5rem_11rem]";

/** At or below this much left, the figure turns red. */
const NEARLY_OUT_PERCENT = 10;

function LimitRowContent({
  label,
  description,
  remaining,
  timeLeft,
  color,
  nested = false,
  children,
}: {
  readonly label: ReactNode;
  readonly description?: string | undefined;
  readonly remaining: number;
  readonly timeLeft: number | null;
  readonly color: string;
  readonly nested?: boolean;
  readonly children?: ReactNode;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const displayed = usageLimitDisplayPercent(remaining, showUsed);
  const [barRef, paceMark] = usePaceMark(
    timeLeft === null ? null : usageLimitDisplayPercent(timeLeft, showUsed),
  );
  return (
    <>
      <span className={cn("flex min-w-0 flex-col", nested && "ps-4")}>
        <span
          className={cn(
            "flex min-w-0 items-center gap-1.5 wrap-anywhere",
            nested ? "text-muted-foreground" : "font-medium text-foreground",
          )}
        >
          {label}
        </span>
        {description ? (
          <span className="text-xs font-normal text-muted-foreground">{description}</span>
        ) : null}
      </span>
      <span
        ref={barRef}
        aria-hidden
        className="relative order-1 col-span-full block h-5 @2xl/limits:order-none @2xl/limits:col-span-1"
      >
        <LimitBarFill displayed={displayed} color={color} paceMark={paceMark} />
      </span>
      <span
        className={cn(
          "text-end whitespace-nowrap tabular-nums",
          nested ? "text-foreground" : "font-medium text-foreground",
          remaining <= NEARLY_OUT_PERCENT && "text-destructive",
        )}
      >
        {showUsed ? gt`${{ used: displayed }}% used` : gt`${{ remaining }}% left`}
      </span>
      <span className="order-2 col-span-full flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums empty:hidden @2xl/limits:order-none @2xl/limits:col-span-1 @2xl/limits:justify-end @2xl/limits:empty:flex">
        {children}
      </span>
    </>
  );
}

type AccountRowProps = {
  readonly account: LimitAccount;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly color: string;
  readonly now: number;
  /** The window's own name when one account has it to itself; pooled accounts show theirs. */
  readonly windowLabel?: string | undefined;
  readonly description?: string | undefined;
  readonly showChip?: boolean;
};

function AccountRow({ account, ...props }: AccountRowProps) {
  return account.redeem ? (
    <RedeemableRow account={account} redeemAt={account.redeem} {...props} />
  ) : (
    <AccountRowTrigger account={account} redeem={null} {...props} />
  );
}

/**
 * The confirm is a sibling of the popover, not a child: dialogs stack under
 * popovers, and the popover closes as the confirm opens.
 */
function RedeemableRow({
  redeemAt,
  ...props
}: AccountRowProps & {
  readonly redeemAt: NonNullable<LimitAccount["redeem"]>;
}) {
  const redeem = useResetCredit(redeemAt.environmentId);
  const gt = useGT();
  return (
    <>
      <AccountRowTrigger redeem={redeem} {...props} />
      <ResetCreditDialog
        open={redeem.confirming}
        onOpenChange={redeem.setConfirming}
        choice={redeem.choice}
        onConfirm={() => void redeem.redeem()}
        disabled={!redeem.canManageProviders}
      />
      {/* The popover closed before the confirm, so progress and the outcome need a home outside it. */}
      {redeem.busyKey !== null || redeem.status ? (
        <span role="status" className="block px-5 pb-2.5 text-xs text-muted-foreground">
          <AccountName account={props.account} className="font-medium text-foreground" />{" "}
          {redeem.busyKey !== null ? gt`Using reset credit…` : redeem.status}
        </span>
      ) : null}
    </>
  );
}

function AccountRowTrigger({
  account,
  window,
  reset,
  redeem,
  color,
  now,
  windowLabel,
  description,
  showChip = false,
}: AccountRowProps & { readonly redeem: AccountPayload["redeem"] }) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const popover = use(AccountPopoverContext) ?? undefined;
  const gt = useGT();
  const m = useMessages();
  const remaining = remainingPercent(window);
  const timeLeft = paceRemainingPercent(window, now);
  const pace = paceOf(window, now);
  const resetsIn = formatResetsIn(window, now, m);
  const credits = account.limits.resetCredits?.availableCount ?? 0;
  const name =
    windowLabel ??
    account.displayName ??
    (account.email ? accountInitials(account.email) : account.driver);
  const rowLabel = [
    showUsed
      ? gt`${{ name }}: ${{ used: usageLimitDisplayPercent(remaining, true) }}% used`
      : gt`${{ name }}: ${{ remaining }}% left`,
    resetsIn,
    timeLeft === null ? null : gt`${{ timeLeft }}% of the window left`,
    pace ? m(PACE[pace].label) : null,
    credits
      ? gt`${plural(
          { count: credits },
          {
            one: part`${{ count: credits }} reset credit banked`,
            other: part`${{ count: credits }} reset credits banked`,
          },
        )}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <PopoverTrigger
      handle={popover}
      payload={{ account, window, reset, redeem }}
      render={
        <button
          type="button"
          aria-label={rowLabel}
          className={cn(
            LIMIT_ROW,
            "cursor-pointer outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[popup-open]:bg-muted/50",
          )}
        />
      }
    >
      <LimitRowContent
        label={
          windowLabel ?? (
            <>
              <AccountName account={account} />
              {showChip && account.displayName && account.email ? (
                <AccountChip email={account.email} />
              ) : null}
            </>
          )
        }
        description={description}
        remaining={remaining}
        timeLeft={timeLeft}
        color={color}
        nested={windowLabel === undefined}
      >
        {credits ? (
          <span className="inline-flex items-center gap-1 text-foreground">
            <TicketIcon className="size-3.5 shrink-0" aria-hidden />
            {credits}
          </span>
        ) : null}
        {resetsIn}
      </LimitRowContent>
    </PopoverTrigger>
  );
}

function PoolWindowRows({
  pool,
  color,
  now,
  label,
  description,
}: {
  readonly pool: LimitPoolWindow;
  readonly color: string;
  readonly now: number;
  readonly label: string;
  readonly description?: string | undefined;
}) {
  const m = useMessages();
  const gt = useGT();
  const restores = new Map(pool.resets.map((reset) => [reset.member.account.key, reset]));
  const colorOf = (account: LimitAccount) =>
    normalizeProviderAccentColor(account.accentColor) ?? color;
  const only = pool.columns.length === 1 ? pool.columns[0] : undefined;
  if (only?.window) {
    return (
      <AccountRow
        account={only.account}
        window={only.window}
        reset={restores.get(only.account.key)}
        color={colorOf(only.account)}
        now={now}
        windowLabel={label}
        description={description}
      />
    );
  }
  const nextRefill = pool.resets.find((reset) => reset.at > now && reset.restoresPercent > 0);
  const names = pool.columns.map((column) => column.account.displayName);
  return (
    <div className="py-1">
      <div className={LIMIT_ROW}>
        <LimitRowContent
          label={label}
          description={description}
          remaining={pool.remainingPercent}
          timeLeft={pool.paceRemainingPercent}
          color={color}
        >
          {pool.pace ? <PaceIcon pace={pool.pace} /> : null}
          {nextRefill
            ? gt`+${{ percent: nextRefill.restoresPercent }}% in ${{ duration: formatDuration(nextRefill.at - now, m) }}`
            : null}
        </LimitRowContent>
      </div>
      {pool.columns.map((member) =>
        member.window ? (
          <AccountRow
            key={member.account.key}
            account={member.account}
            window={member.window}
            reset={restores.get(member.account.key)}
            color={colorOf(member.account)}
            now={now}
            showChip={names.filter((name) => name === member.account.displayName).length > 1}
          />
        ) : pool.kind === "monthly" && member.account.limits.zeroSpendCap ? (
          <div
            key={member.account.key}
            className="flex items-center justify-between gap-4 px-5 py-2.5 text-sm text-muted-foreground"
          >
            <AccountName account={member.account} className="min-w-0 ps-4 wrap-anywhere" />
            <span className="shrink-0 text-xs">{gt`$0 cap`}</span>
          </div>
        ) : null,
      )}
    </div>
  );
}

type ExternalUsageLink = ReturnType<typeof collectExternalUsageLinks>[number];

function ExternalUsageMessage({ link }: { readonly link: ExternalUsageLink }) {
  return link.url === CHATGPT_USAGE_URL ? (
    <T>
      T3 Code cannot show limits for ChatGPT connections. View your usage in ChatGPT, or use a Codex
      CLI subscription login to see limits here.
    </T>
  ) : (
    (link.message ?? null)
  );
}

function ManageUsageButton({ link }: { readonly link: ExternalUsageLink }) {
  const gt = useGT();
  return (
    <Button
      variant="ghost-muted"
      size="xs"
      onClick={() => void ensureLocalApi().shell.openExternal(link.url)}
    >
      {gt`Manage usage`}
      <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

/** A provider that already has limit bars keeps its external usage note behind an info button. */
function ExternalUsageInfo({ link }: { readonly link: ExternalUsageLink }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        render={<Button size="icon-micro" variant="ghost-muted" aria-label={link.label} />}
      >
        <InfoIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup
        side="bottom"
        align="start"
        width="md"
        padding="compact"
        aria-label={link.label}
      >
        <div className="flex flex-col items-start gap-1.5 text-xs">
          <p className="text-foreground">
            <ExternalUsageMessage link={link} />
          </p>
          <p className="break-words text-muted-foreground">{link.accounts.join(", ")}</p>
          <span className="-ms-2">
            <ManageUsageButton link={link} />
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function PoolSection({
  pool,
  now,
  links,
}: {
  readonly pool: LimitPool;
  readonly now: number;
  readonly links: readonly ExternalUsageLink[];
}) {
  const color = barColor(pool.driver);
  const label = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const windows = displayLimitWindows(pool);
  const m = useMessages();
  return (
    <section className="@container/limits overflow-hidden rounded-2xl bg-card pt-3 pb-2 shadow-rest">
      <div className="flex items-center gap-1 px-5 py-1.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ProviderInstanceIcon
            driverKind={pool.driver}
            displayName={label}
            indicatorBackground="var(--card)"
            className="size-5"
            iconClassName="size-4 text-foreground/80"
          />
          {label}
        </h2>
        {links.map((link) => (
          <ExternalUsageInfo key={`${link.driver}:${link.url}`} link={link} />
        ))}
      </div>
      {windows.map((window) => {
        const details =
          pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool, m) : undefined;
        return (
          <PoolWindowRows
            key={`${window.kind}:${window.id}`}
            pool={window}
            color={color}
            now={now}
            label={details?.label ?? window.label}
            description={details?.description}
          />
        );
      })}
    </section>
  );
}

export function UsageLimitsPooled({
  presentations,
  now,
}: {
  readonly presentations: LimitPresentations;
  readonly now: number;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const [accountPopover] = useState(() => PopoverCreateHandle<AccountPayload>());
  const accountPopoverActions = useRef<PopoverPrimitive.Root.Actions | null>(null);
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  const quotaSources = collectHttpQuotaSources(presentations);
  const notices = collectLimitNotices(presentations, m);
  const externalLinks = collectExternalUsageLinks(presentations, m);
  const unplacedLinks = externalLinks.filter(
    (link) => !pools.some((pool) => pool.driver === link.driver),
  );
  return (
    <div className="flex flex-col gap-4">
      {pools.length === 0 &&
      notices.length === 0 &&
      externalLinks.length === 0 &&
      quotaSources.length === 0 ? (
        <SettingsGroup
          divided={false}
          className="px-5 py-16 text-center text-sm text-muted-foreground"
        >
          <p className="text-balance">
            <T>No provider on the selected environments reports subscription limits.</T>
          </p>
        </SettingsGroup>
      ) : null}
      <AccountPopoverContext value={accountPopover}>
        {pools.map((pool) => (
          <Fragment key={pool.driver}>
            <PoolSection
              pool={pool}
              now={now}
              links={externalLinks.filter((link) => link.driver === pool.driver)}
            />
          </Fragment>
        ))}
      </AccountPopoverContext>
      <Popover handle={accountPopover} actionsRef={accountPopoverActions}>
        {({ payload }) =>
          payload ? (
            <ActiveAccountPopover
              handle={accountPopover}
              actions={accountPopoverActions}
              payload={payload}
              pools={pools}
              presentations={presentations}
              now={now}
            />
          ) : null
        }
      </Popover>
      {quotaSources.map((source) => (
        <section key={source.key} className="space-y-3 rounded-2xl bg-card p-5 shadow-rest">
          <h2 className="text-sm font-medium">{source.label}</h2>
          {source.quotaAccounts?.map((account) => (
            <div key={account.id} className="space-y-1">
              <h3 className="text-sm font-medium">{account.label}</h3>
              {account.windows.map((window) => {
                const remaining = remainingPercent(window);
                const reset = formatResetsIn(window, now, m);
                return (
                  <div
                    key={window.id}
                    className="flex justify-between gap-3 text-sm text-muted-foreground"
                  >
                    <span>{window.label}</span>
                    <span>
                      {showUsed
                        ? gt`${{ used: usageLimitDisplayPercent(remaining, true) }}% used`
                        : gt`${{ remaining }}% left`}
                      {reset ? ` · ${reset}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
      {unplacedLinks.map((link) => (
        <section
          key={`${link.driver}:${link.url}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-5 shadow-rest"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {link.url === CHATGPT_USAGE_URL ? (
              <OpenAI className="size-5 shrink-0" aria-hidden="true" />
            ) : null}
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{link.label}</h2>
              <p className="text-xs break-words text-muted-foreground">
                {link.accounts.join(", ")}
              </p>
              <p className="max-w-xl text-xs text-muted-foreground empty:hidden">
                <ExternalUsageMessage link={link} />
              </p>
            </div>
          </div>
          <ManageUsageButton link={link} />
        </section>
      ))}
      <LimitNotices notices={notices} />
    </div>
  );
}

function LimitNotices({ notices }: { readonly notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <Alert variant="warning" controlAlignment="first-line">
      <AlertTriangleIcon />
      {notices.map((notice) => (
        <AlertTitle key={notice} className="break-words">
          {notice}
        </AlertTitle>
      ))}
    </Alert>
  );
}
