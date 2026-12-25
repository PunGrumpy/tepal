import { ChatGptUsageButton } from "../settings/ChatGptUsageButton";
import { usesChatGptSharing } from "@t3tools/shared/usageLimits";
import { RefreshIcon } from "~/components/ui/refresh-icon";
import { useAtomValue } from "@effect/atom-react";
import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import * as Atom from "effect/reactivity/Atom";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  USAGE_CONTRACT_VERSION,
  type UsageProviderKind,
  type UsageSummaryInput,
} from "@t3tools/contracts/usage";
import { CircleAlertIcon, ChevronDownIcon, InfoIcon, SlidersHorizontalIcon } from "lucide-react";
import { T, useGT, useLocale, useMessages, Var, plural, part } from "gt-react";
import { Fragment, useEffect, useEffectEvent, useRef, useState } from "react";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Cause from "effect/Cause";
import { environmentIdsKey, refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import {
  updatingProvidersLabel,
  usageEnvironmentProgress,
  usageLoadingState,
} from "@t3tools/client-runtime/state/usage-progress";

import { isCompatibleUsageContractVersion, type MergedUsage } from "@t3tools/shared/usageMerge";

import { cn } from "../../lib/utils";
import {
  handleHighlightedPinKeyDown,
  isPinnedSectionBoundary,
  useSetEnvironmentPinned,
} from "../../hooks/useEnvironmentPin";
import { useOrderWhileOpen } from "../../hooks/useOrderWhileOpen";
import { usePrimarySettings } from "../../hooks/useSettings";
import { resolveHour12 } from "../../timestampFormat";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentPresentations } from "../../state/presentation";
import { primaryServerKeybindingsAtom, serverEnvironment } from "../../state/server";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { shortcutLabelForCommand } from "../../keybindings";
import type { EnvironmentUsageStatus } from "@t3tools/client-runtime/state/usage-selection";
import { useUsage } from "../../state/usage";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  enumerateDays,
  enumerateHourStarts,
  formatCount,
  formatDateTimeShort,
  formatDayShort,
  formatPercent,
  formatTokens,
  formatUsd,
  makeWindow,
} from "@t3tools/shared/usageFormat";
import {
  formatUsageContractMismatch,
  formatCacheSavings,
  usageSourceMessages,
} from "@t3tools/shared/usageFormatCopy";
import { Button, InlineButton } from "../ui/button";
import { ProjectPinButton } from "../ProjectPinButton";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { Skeleton } from "../ui/skeleton";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SettingsGroup } from "../settings/SettingsGroup";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import type { UsageAccessPrompt } from "@t3tools/client-runtime/state/usage-access";
import { UsageAccessQuestion } from "./UsageAccessDialog";
import { UsageLimitsSection } from "./UsageLimits";
import { UsagePriceOverrides } from "./UsagePriceOverrides";
import { ProviderMark, UsageBreakdownTable } from "./UsageBreakdownTable";
import { UsageProviderChart } from "./UsageProviderChart";
import { SpeedPremium, UsageModelDialog } from "./UsageModelDialog";
import { UsageShareBar } from "./UsageShareBar";
import {
  costTypeSegments,
  figureClass,
  speedCostSegments,
  tokenTypeSegments,
} from "./usageBreakdown";
import {
  METRIC_OPTIONS,
  WINDOW_OPTIONS,
  resolveUsageShortcut,
  type UsageMetric,
} from "./usageShortcuts";
import { PROVIDER_ORDER, PROVIDER_PRESENTATION, providersWithUsage } from "./usageProviders";
import {
  readUsagePagePreferences,
  saveUsagePagePreferences,
  type UsagePagePreferences,
} from "./usagePagePreferences";

function isUsageMetric(value: string | null | undefined): value is UsageMetric {
  return METRIC_OPTIONS.some((option) => option.value === value);
}

function isUsageWindowDays(value: number): value is UsagePagePreferences["windowDays"] {
  return WINDOW_OPTIONS.some((option) => option.days === value);
}

const providerLabel = (provider: UsageProviderKind) => PROVIDER_PRESENTATION[provider].label;

function usageLoading(
  showingKept: boolean,
  selectedEnvironments: Parameters<typeof usageLoadingState>[0],
  refreshingUsage: boolean,
  hiddenProviders: ReadonlySet<UsageProviderKind>,
) {
  if (showingKept) {
    return { partial: true, everyProvider: true, providers: new Set<UsageProviderKind>() };
  }
  const state = usageLoadingState(selectedEnvironments, refreshingUsage);
  const providers = new Set([...state.providers].filter((p) => !hiddenProviders.has(p)));
  return {
    partial: state.everyProvider || providers.size > 0,
    everyProvider: state.everyProvider,
    providers,
  };
}

/** Keep dialog selection outside UsagePage so opening/closing rerenders only its host. */
const selectedUsageModelKeyAtom = Atom.make<string | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("usage:selected-model-key"),
);

function selectUsageModel(key: string | null): void {
  appAtomRegistry.set(selectedUsageModelKeyAtom, key);
}

function UsageModelDialogHost({
  models,
  onSetPrice,
  ...dialogProps
}: Omit<Parameters<typeof UsageModelDialog>[0], "model" | "onSetPrice" | "onClose"> & {
  readonly models: MergedUsage["models"];
  readonly onSetPrice: (model: string) => void;
}) {
  const selectedKey = useAtomValue(selectedUsageModelKeyAtom);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the shared selected-model atom on unmount
  useEffect(() => () => selectUsageModel(null), []);
  const model =
    selectedKey === null
      ? undefined
      : models.find((candidate) => `${candidate.provider}:${candidate.model}` === selectedKey);
  if (model === undefined) return null;
  return (
    <UsageModelDialog
      {...dialogProps}
      model={model}
      onSetPrice={() => {
        selectUsageModel(null);
        onSetPrice(model.model);
      }}
      onClose={() => selectUsageModel(null)}
    />
  );
}

export function UsagePage() {
  const [preferences, setPreferences] = useState(readUsagePagePreferences);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const hour12 = usePrimarySettings((settings) => resolveHour12(settings.timestampFormat));
  const gt = useGT();
  const locale = useLocale();
  const m = useMessages();
  const shortcutTitle = (
    option: (typeof METRIC_OPTIONS)[number] | (typeof WINDOW_OPTIONS)[number],
  ) => {
    const shortcut = shortcutLabelForCommand(keybindings, option.command, {
      context: { usagePageOpen: true },
    });
    return shortcut ? gt`${{ label: m(option.label) }} (${{ shortcut }})` : m(option.label);
  };
  const [windowSelection, setWindowSelection] = useState(() => ({
    days: preferences.windowDays,
    window: makeWindow(
      preferences.windowDays,
      undefined,
      preferences.windowDays === 1 ? "hour" : "day",
    ),
  }));
  const metric = preferences.metric;
  const showingLimits = metric === "limits";
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [limitsNow, setLimitsNow] = useState(() => Date.now());
  const refreshingRef = useRef(false);
  const modalActionsRef = useRef<DialogPrimitive.Root.Actions | null>(null);
  const [priceDialog, setPriceDialog] = useState<{ readonly model?: string } | null>(null);
  const [selectedEnvironmentIds, setSelectedEnvironmentIds] =
    useState<ReadonlySet<EnvironmentId> | null>(null);
  const hiddenProviders = new Set(preferences.hiddenProviders);
  const { days: windowDays, window } = windowSelection;
  const isPast24Hours = windowDays === 1;
  const {
    merged: answeredUsage,
    environments,
    selectedEnvironments,
    shown,
    isPartial,
    refresh,
  } = useUsage(window, selectedEnvironmentIds, hiddenProviders);
  const merged = shown?.merged ?? answeredUsage;
  const shownWindow = shown?.window ?? window;
  const shownHourly = shownWindow.resolution === "hour";
  const refreshingUsage = isRefreshing && !showingLimits;
  const showingKept = shown !== null && shown.window !== window;
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const presentationsWithProviders = useAtomValue(
    environmentPresentations.presentationsWithProvidersAtom,
  );
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });

  const accessPrompts: UsageAccessPrompt[] = selectedEnvironments.flatMap((environment) =>
    environment.accessRequests.map((request) => ({
      environmentId: environment.environmentId,
      environmentLabel: environment.label,
      instanceId: request.instanceId,
      driver: request.driver,
    })),
  );

  const canReadDiagnostics = selectedEnvironments.some(
    (environment) => environment.canReadDiagnostics,
  );

  const updatePreferences = (patch: Partial<UsagePagePreferences>) => {
    const nextPreferences = { ...preferences, ...patch };
    setPreferences(nextPreferences);
    saveUsagePagePreferences(nextPreferences);
  };
  const selectWindow = (days: number) => {
    if (!isUsageWindowDays(days)) return;
    updatePreferences({ windowDays: days });
    setWindowSelection({
      days,
      window: makeWindow(days, undefined, days === 1 ? "hour" : "day"),
    });
  };
  const selectMetric = (nextMetric: UsageMetric) => {
    if (nextMetric === "limits") setLimitsNow(Date.now());
    updatePreferences({ metric: nextMetric });
  };
  const refreshLimits = (automatic = false) =>
    // Settled so the timestamp still advances when a refresh throws.
    settlePromise(() =>
      Promise.all(
        Array.from(presentations, ([environmentId, presentation]) => {
          if (selectedEnvironmentIds !== null && !selectedEnvironmentIds.has(environmentId)) return;
          if (presentation.connection.phase === "connected" && presentation.serverConfig !== null) {
            return refreshUsageLimits(
              environmentId,
              () =>
                refreshProviders({
                  environmentId,
                  input: { limitsOnly: true, fresh: !automatic },
                }),
              automatic,
            );
          }
        }),
      ),
    ).then((result) => {
      setLimitsNow(Date.now());
      if (!AsyncResult.isSuccess(result)) throw Cause.squash(result.cause);
    });
  const onUsageKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      isCommandPaletteOpen() ||
      isModelPickerOpen()
    )
      return;

    const command = resolveUsageShortcut(event, keybindings);
    if (command === "usage.open") {
      event.preventDefault();
      event.stopPropagation();
      modalActionsRef.current?.close();
      return;
    }
    const metricOption = METRIC_OPTIONS.find((option) => option.command === command);
    const periodOption = WINDOW_OPTIONS.find((option) => option.command === command);
    if (!metricOption && !periodOption) return;

    event.preventDefault();
    event.stopPropagation();
    if (metricOption) selectMetric(metricOption.value);
    if (periodOption && !showingLimits) selectWindow(periodOption.days);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window capture keydown listener for usage metric, period, and close shortcuts
  useEffect(() => {
    globalThis.window.addEventListener("keydown", onUsageKeyDown, true);
    return () => globalThis.window.removeEventListener("keydown", onUsageKeyDown, true);
  }, []);

  const refreshWindow = () => {
    if (refreshingRef.current) return;

    if (showingLimits) {
      refreshingRef.current = true;
      setIsRefreshing(true);
      void refreshLimits().finally(() => {
        refreshingRef.current = false;
        setIsRefreshing(false);
      });
      return;
    }
    const nextWindow = makeWindow(windowDays, undefined, isPast24Hours ? "hour" : "day");
    if (
      nextWindow.sinceDay !== window.sinceDay ||
      nextWindow.untilDay !== window.untilDay ||
      nextWindow.sinceTime !== window.sinceTime ||
      nextWindow.untilTime !== window.untilTime
    ) {
      setWindowSelection({ days: windowDays, window: nextWindow });
    }
    refreshingRef.current = true;
    setIsRefreshing(true);
    void refresh(nextWindow).finally(() => {
      refreshingRef.current = false;
      setIsRefreshing(false);
    });
  };
  const connectedLimitsEnvironments = environmentIdsKey(
    [...presentations]
      .filter(
        ([environmentId, presentation]) =>
          presentation.connection.phase === "connected" &&
          presentation.serverConfig !== null &&
          (selectedEnvironmentIds === null || selectedEnvironmentIds.has(environmentId)),
      )
      .map(([environmentId]) => environmentId),
  );
  const autoRefreshLimits = useEffectEvent(() => {
    void refreshLimits(true);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refreshes provider limits from the server when the connected environment set changes
  useEffect(() => {
    if (showingLimits && connectedLimitsEnvironments) autoRefreshLimits();
  }, [showingLimits, connectedLimitsEnvironments]);

  const days = enumerateDays(shownWindow.sinceDay, shownWindow.untilDay);
  const hours =
    shownWindow.sinceTime === undefined || shownWindow.untilTime === undefined
      ? []
      : enumerateHourStarts(shownWindow.sinceTime, shownWindow.untilTime);
  const showChatGptSharing =
    !hiddenProviders.has("codex") &&
    [...presentationsWithProviders].some(
      ([id, presentation]) =>
        (selectedEnvironmentIds === null || selectedEnvironmentIds.has(id)) &&
        (presentation.serverConfig?.providers ?? []).some(usesChatGptSharing),
    );

  const windowLabel =
    shownHourly && shownWindow.sinceTime !== undefined && shownWindow.untilTime !== undefined
      ? gt`${{ start: formatDateTimeShort(shownWindow.sinceTime, shownWindow.timeZone, hour12, locale) }} to ${{ end: formatDateTimeShort(shownWindow.untilTime, shownWindow.timeZone, hour12, locale) }}`
      : gt`${{ start: formatDayShort(shownWindow.sinceDay, locale) }} to ${{ end: formatDayShort(shownWindow.untilDay, locale) }}`;
  const windowOptionLabel = WINDOW_OPTIONS.find((option) => option.days === windowDays)?.label;
  const topbarContent = (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 py-2">
      <h1 className="text-sm font-semibold text-foreground max-[22rem]:sr-only">
        <T>Usage</T>
      </h1>
      <ToggleGroup
        aria-label={gt`Usage metric`}
        variant="segmented"
        value={[metric]}
        onValueChange={(next) => {
          const value = next[0];
          if (isUsageMetric(value)) selectMetric(value);
        }}
      >
        {METRIC_OPTIONS.map((option) => (
          <Toggle key={option.value} value={option.value} title={shortcutTitle(option)}>
            {m(option.label)}
          </Toggle>
        ))}
      </ToggleGroup>
      <div className="order-last -ms-2.5 -me-8 flex min-w-0 basis-full items-center gap-1 @3xl/usage-header:order-none @3xl/usage-header:ms-auto @3xl/usage-header:me-0 @3xl/usage-header:basis-auto">
        <UsageEnvironmentFilter
          environments={environments}
          selectedEnvironments={selectedEnvironments}
          selectedEnvironmentIds={selectedEnvironmentIds}
          onSelectionChange={setSelectedEnvironmentIds}
          showUsageStatus={!showingLimits}
          refreshing={refreshingUsage}
          isPartial={isPartial}
          duplicateSources={merged.duplicateSources}
          contractMismatches={merged.contractMismatches}
          onOpenModelPrices={() => setPriceDialog({})}
        />
        <UsageProviderFilter
          hiddenProviders={hiddenProviders}
          onChange={(next) => updatePreferences({ hiddenProviders: next })}
        />
        {/* Limits are always current, so they have no period. */}
        {showingLimits ? null : (
          <Select value={String(windowDays)} onValueChange={(value) => selectWindow(Number(value))}>
            <SelectTrigger
              aria-label={gt`Usage period`}
              size="compact"
              variant="ghost"
              className="w-auto min-w-0 shrink-0"
            >
              <SelectValue>{windowOptionLabel && m(windowOptionLabel)}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {WINDOW_OPTIONS.map((option) => (
                <SelectItem
                  key={option.days}
                  value={String(option.days)}
                  title={shortcutTitle(option)}
                >
                  {m(option.label)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        )}
      </div>
      <Button
        onClick={refreshWindow}
        aria-label={showingLimits ? gt`Refresh limits` : gt`Refresh usage`}
        aria-busy={isRefreshing}
        disabled={isRefreshing || (!showingLimits && !canReadDiagnostics)}
        size="icon-sm"
        variant="ghost"
        className="ms-auto @3xl/usage-header:ms-0"
      >
        <RefreshIcon size="sm" refreshing={isRefreshing} />
      </Button>
    </div>
  );

  return (
    <AppRouteModal label={gt`Usage`} actionsRef={modalActionsRef}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-sidebar">
        <header className="@container/usage-header flex min-h-12 shrink-0 items-start gap-1 ps-5 pe-2">
          {topbarContent}
          <div className="flex h-11 items-center">
            <AppRouteModalClose />
          </div>
        </header>

        <ScrollArea className="min-h-0 flex-1" observeContent>
          <WorkspacePageContainer width="wide">
            {accessPrompts.length > 0 ? (
              <UsageAccessQuestion prompts={accessPrompts} />
            ) : selectedEnvironments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {environments.length === 0
                  ? showingLimits
                    ? gt`Connect an environment to see limits.`
                    : gt`Connect an environment to see usage.`
                  : showingLimits
                    ? gt`Select an environment to see limits.`
                    : gt`Select an environment to see usage.`}
              </p>
            ) : showingLimits ? (
              <UsageLimitsSection
                selectedEnvironmentIds={selectedEnvironmentIds}
                hiddenProviders={hiddenProviders}
                now={limitsNow}
              />
            ) : shown === null ? (
              <UsageSkeleton />
            ) : !canReadDiagnostics ? (
              <div className="space-y-2 py-12 text-center text-sm text-muted-foreground">
                {selectedEnvironments.map((environment) => (
                  <p key={environment.environmentId}>
                    {selectedEnvironments.length > 1
                      ? gt`${{ environment: environment.label }}: ${{ error: environment.error }}`
                      : environment.error}
                  </p>
                ))}
              </div>
            ) : (
              <UsageOverview
                merged={merged}
                shownWindow={shownWindow}
                hour12={hour12}
                days={days}
                hours={hours}
                showingKept={showingKept}
                windowLabel={windowLabel}
                metric={metric === "tokens" ? "tokens" : "cost"}
                selectedEnvironments={selectedEnvironments}
                hiddenProviders={hiddenProviders}
                refreshingUsage={refreshingUsage}
                showChatGptSharing={showChatGptSharing}
                onSelectModel={selectUsageModel}
              />
            )}
          </WorkspacePageContainer>
        </ScrollArea>
      </div>
      {showingLimits ? null : (
        <UsageModelDialogHost
          models={merged.models}
          environments={shown?.environments ?? selectedEnvironments}
          metric={metric === "tokens" ? "tokens" : "cost"}
          chartWindow={{
            days,
            hours,
            resolution: shownHourly ? "hour" : "day",
            timeZone: shownWindow.timeZone,
            referenceTime: shownWindow.untilTime,
            hour12,
          }}
          onSetPrice={(model) => setPriceDialog({ model })}
        />
      )}
      {priceDialog ? (
        <UsagePriceOverrides
          usage={environments}
          initialSelectedEnvironmentIds={selectedEnvironmentIds}
          initialModel={priceDialog.model}
          onOpenChange={(open) => {
            if (!open) setPriceDialog(null);
          }}
        />
      ) : null}
    </AppRouteModal>
  );
}

function UsageOverview({
  merged,
  shownWindow,
  hour12,
  days,
  hours,
  showingKept,
  windowLabel,
  metric,
  selectedEnvironments,
  hiddenProviders,
  refreshingUsage,
  showChatGptSharing,
  onSelectModel,
}: {
  readonly merged: MergedUsage;
  readonly shownWindow: UsageSummaryInput;
  readonly hour12: boolean;
  readonly days: readonly string[];
  readonly hours: readonly string[];
  readonly showingKept: boolean;
  readonly windowLabel: string;
  readonly metric: "tokens" | "cost";
  readonly selectedEnvironments: readonly EnvironmentUsageStatus[];
  readonly hiddenProviders: ReadonlySet<UsageProviderKind>;
  readonly refreshingUsage: boolean;
  readonly showChatGptSharing: boolean;
  readonly onSelectModel: (key: string) => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const m = useMessages();
  const shownHourly = shownWindow.resolution === "hour";
  const loading = usageLoading(showingKept, selectedEnvironments, refreshingUsage, hiddenProviders);
  // Copy the primitive; JSX reads of loading.partial would merge all derivations into one compiler cache
  // scope.
  const loadingPartial = loading.partial === true;
  const unpricedShare = formatPercent(merged.costQuality.unpricedShare, undefined, locale);
  const loadingProviders = new Set(
    PROVIDER_ORDER.filter((provider) => loading.everyProvider || loading.providers.has(provider)),
  );
  const providersWithData = new Set(providersWithUsage(merged.providers));
  // Only loading.providers excludes hidden providers without data. Filter a fresh array so the compiler can
  // cache independently.
  const activeProviders = [...PROVIDER_ORDER].filter(
    (provider) => providersWithData.has(provider) || loading.providers.has(provider),
  );
  const chartLoadingProviders = new Set(
    activeProviders.filter((provider) => loadingProviders.has(provider)),
  );
  const sourceMessages = usageSourceMessages(
    selectedEnvironments.flatMap(
      (environment) =>
        environment.summary?.sources.filter(
          (source) => !hiddenProviders.has(source.fingerprint.provider),
        ) ?? [],
    ),
    m,
  );
  const isEmpty = !loadingPartial && merged.totalTokens === 0 && merged.costUsd === 0;

  return (
    <div aria-busy={loadingPartial} className="flex flex-col gap-4">
      {sourceMessages.map((message) => (
        <p key={message} className="flex items-start gap-2 px-1 text-xs text-muted-foreground">
          <CircleAlertIcon className="mt-px size-3.5 shrink-0" aria-hidden />
          {message}
        </p>
      ))}
      <SettingsGroup divided={false} className="flex flex-col gap-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="sr-only">
              {shownHourly
                ? metric === "tokens"
                  ? gt`Hourly processed tokens`
                  : gt`Hourly cost`
                : metric === "tokens"
                  ? gt`Daily processed tokens`
                  : gt`Daily cost`}
            </h2>
            <p
              className={cn(
                "text-3xl font-semibold text-foreground tabular-nums",
                figureClass(loadingPartial),
              )}
            >
              {metric === "cost"
                ? formatUsd(merged.costUsd, locale)
                : formatTokens(merged.totalTokens, locale)}
            </p>
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              <span>{windowLabel}</span>
              <span aria-hidden>·</span>
              <span className={figureClass(loadingPartial)}>
                {gt`${plural(
                  { count: merged.sessions },
                  {
                    one: part`${{ formatted: formatCount(merged.sessions, locale) }} session`,
                    other: part`${{ formatted: formatCount(merged.sessions, locale) }} sessions`,
                  },
                )}`}
              </span>
              {metric === "cost" ? (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <T>API estimate</T>
                    {merged.costQuality.unpricedShare > 0 ? (
                      <Popover>
                        <PopoverTrigger
                          openOnHover
                          render={<InlineButton tone="muted" />}
                          aria-label={gt`Unpriced usage details`}
                        >
                          <InfoIcon className="size-3" aria-hidden />
                        </PopoverTrigger>
                        <PopoverPopup side="top" tooltipStyle>
                          <T>
                            API estimate excludes <Var>{unpricedShare}</Var> unpriced records.
                          </T>
                        </PopoverPopup>
                      </Popover>
                    ) : null}
                  </span>
                </>
              ) : null}
            </p>
          </div>
          {showChatGptSharing ? (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <T>ChatGPT shared usage</T>
              <ChatGptUsageButton size="xs" />
            </div>
          ) : null}
        </div>

        {isEmpty ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            <T>No activity in this window.</T>
          </p>
        ) : (
          <UsageProviderChart
            providers={activeProviders}
            loadingProviders={chartLoadingProviders}
            days={days}
            daily={merged.daily}
            hours={hours}
            hourly={merged.hourly}
            metric={metric}
            referenceTime={shownWindow.untilTime}
            resolution={shownHourly ? "hour" : "day"}
            timeZone={shownWindow.timeZone}
            hour12={hour12}
          />
        )}
      </SettingsGroup>

      {isEmpty ? null : (
        <>
          <UsageBreakdownTable
            merged={merged}
            metric={metric}
            providers={activeProviders}
            loadingProviders={loadingProviders}
            loadingPartial={loadingPartial}
            hourly={shownHourly}
            hours={hours}
            timeZone={shownWindow.timeZone}
            hour12={hour12}
            onSelectModel={onSelectModel}
          />
          <UsageDetails merged={merged} metric={metric} loading={loadingPartial} />
        </>
      )}
    </div>
  );
}

function UsageDetails({
  merged,
  metric,
  loading,
}: {
  readonly merged: MergedUsage;
  readonly metric: "tokens" | "cost";
  readonly loading: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const m = useMessages();
  return (
    <SettingsGroup divided={false} className="flex flex-col gap-6 p-5">
      <h2 className="sr-only">
        <T>Totals</T>
      </h2>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-5">
        <Metric
          loading={loading}
          label={gt`Processed tokens`}
          value={formatTokens(merged.totalTokens, locale)}
        />
        <Metric
          loading={loading}
          label={gt`Cached input`}
          value={formatTokens(merged.cachedInputTokens, locale)}
        />
        <Metric
          loading={loading}
          label={gt`Uncached input`}
          value={formatTokens(merged.uncachedInputTokens, locale)}
        />
        <Metric
          loading={loading}
          label={gt({ context: "output tokens" })`Output`}
          value={formatTokens(merged.outputTokens, locale)}
        />
        <Metric
          loading={loading}
          label={gt`Cache savings`}
          value={formatCacheSavings(merged.costQuality, m, locale)}
        />
      </dl>

      {merged.totalTokens > 0 ? (
        <div
          className={cn(
            "grid gap-x-12 gap-y-6 lg:auto-cols-fr lg:grid-flow-col",
            figureClass(loading),
          )}
        >
          {metric === "tokens" ? (
            <UsageShareBar
              label={gt`Tokens by type`}
              segments={tokenTypeSegments(merged)}
              format={(value) => formatTokens(value, locale)}
            />
          ) : (
            <>
              <UsageShareBar
                label={gt`Cost by type`}
                segments={costTypeSegments(merged.categoryCost)}
                format={(value: number) => formatUsd(value, locale)}
              />
              {merged.speedCost.fast + merged.speedCost.ultrafast > 0 ? (
                <UsageShareBar
                  label={gt`Cost by speed`}
                  segments={speedCostSegments(merged.speedCost)}
                  format={(value: number) => formatUsd(value, locale)}
                  aside={<SpeedPremium premiumUsd={merged.speedCost.premium} />}
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </SettingsGroup>
  );
}

function Metric({
  label,
  value,
  loading,
}: {
  readonly label: string;
  readonly value: string;
  readonly loading: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn("text-base font-medium text-foreground tabular-nums", figureClass(loading))}
      >
        {value}
      </dd>
    </div>
  );
}

function UsageCoverageNotice({
  environments,
  duplicateSources,
  contractMismatches,
}: {
  readonly environments: readonly EnvironmentUsageStatus[];
  readonly duplicateSources: readonly string[];
  readonly contractMismatches: MergedUsage["contractMismatches"];
}) {
  const gt = useGT();
  const m = useMessages();
  const failed = environments.filter((environment) => environment.error !== null);
  const mismatchByEnvironment = new Map(
    contractMismatches.map((mismatch) => [mismatch.environmentId, mismatch]),
  );
  const incompatible = environments.flatMap((environment) => {
    const mismatch = mismatchByEnvironment.get(environment.environmentId);
    return mismatch === undefined ? [] : [{ environment, mismatch }];
  });
  if (failed.length === 0 && incompatible.length === 0 && duplicateSources.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-1 border-t border-border px-2 py-2 text-xs text-muted-foreground">
      {failed.map((environment) => (
        <span key={environment.label}>
          {gt`${{ environment: environment.label }}: ${{ error: environment.error }}`}
        </span>
      ))}
      {incompatible.map(({ environment, mismatch }) => (
        <span key={environment.environmentId}>
          {formatUsageContractMismatch(environment.label, mismatch, m)}
        </span>
      ))}
      {duplicateSources.length > 0 ? (
        <span>
          {gt`Counted once across environments sharing a transcript directory: ${{ sources: duplicateSources.join(", ") }}`}
        </span>
      ) : null}
    </div>
  );
}

function UsageEnvironmentFilter({
  environments,
  selectedEnvironments,
  selectedEnvironmentIds,
  onSelectionChange,
  showUsageStatus,
  refreshing,
  isPartial,
  duplicateSources,
  contractMismatches,
  onOpenModelPrices,
}: {
  readonly environments: readonly EnvironmentUsageStatus[];
  readonly selectedEnvironments: readonly EnvironmentUsageStatus[];
  readonly selectedEnvironmentIds: ReadonlySet<EnvironmentId> | null;
  readonly onSelectionChange: (ids: ReadonlySet<EnvironmentId> | null) => void;
  readonly showUsageStatus: boolean;
  readonly refreshing: boolean;
  readonly isPartial: boolean;
  readonly duplicateSources: readonly string[];
  readonly contractMismatches: MergedUsage["contractMismatches"];
  readonly onOpenModelPrices: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [menuOpen, setMenuOpen] = useState(false);
  const setEnvironmentPinned = useSetEnvironmentPinned();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const pinShortcutLabel = shortcutLabelForCommand(keybindings, "thread.pin");
  const orderedEnvironments = useOrderWhileOpen(
    environments,
    (environment) => environment.environmentId,
    menuOpen,
  );
  const allSelected = selectedEnvironmentIds === null;
  const label = allSelected
    ? gt`All environments`
    : selectedEnvironments.length === 1
      ? selectedEnvironments[0]!.label
      : gt`${plural(
          { count: selectedEnvironments.length },
          {
            one: part`${{ count: selectedEnvironments.length }} environments`,
            other: part`${{ count: selectedEnvironments.length }} environments`,
          },
        )}`;
  const hasIssue =
    selectedEnvironments.some((environment) => environment.error !== null) ||
    contractMismatches.length > 0;

  return (
    <Menu open={menuOpen} onOpenChange={setMenuOpen}>
      <MenuTrigger
        render={<Button size="compact" variant="ghost-muted" />}
        className="min-w-0 shrink @3xl/usage-header:max-w-56"
      >
        <span dir="auto" className="min-w-0 truncate">
          {label}
        </span>
        <span className="flex shrink-0 items-center">
          {showUsageStatus && hasIssue ? (
            <CircleAlertIcon
              className="size-3.5 text-warning-foreground"
              aria-label={gt`Some environments could not report usage`}
            />
          ) : (
            <ChevronDownIcon aria-hidden />
          )}
        </span>
      </MenuTrigger>
      <MenuPopup
        align="start"
        onKeyDown={(event) =>
          handleHighlightedPinKeyDown(
            event,
            keybindings,
            orderedEnvironments,
            (environment) => environment.environmentId,
            (environment) => setEnvironmentPinned(environment.environmentId, !environment.pinned),
          )
        }
      >
        <MenuCheckboxItem
          checked={allSelected}
          closeOnClick={false}
          onCheckedChange={(checked) => onSelectionChange(checked ? null : new Set())}
        >
          <T>All environments</T>
        </MenuCheckboxItem>
        <MenuSeparator />
        {orderedEnvironments.map((environment, index) => {
          const checked =
            selectedEnvironmentIds === null ||
            selectedEnvironmentIds.has(environment.environmentId);
          const progress = usageEnvironmentProgress(environment, refreshing);
          const status =
            environment.error !== null
              ? gt`Unavailable`
              : environment.summary !== null &&
                  !isCompatibleUsageContractVersion(
                    environment.summary.contractVersion,
                    USAGE_CONTRACT_VERSION,
                  )
                ? gt`Update required`
                : !environment.isConnected
                  ? gt`Connecting…`
                  : progress.phase === "loading"
                    ? gt`Scanning…`
                    : progress.phase === "stale"
                      ? gt`Refreshing…`
                      : progress.phase === "partway"
                        ? updatingProvidersLabel(progress.providers, providerLabel, m)
                        : gt({ context: "environment usage status" })`Ready`;
          const showPinnedBreak = isPinnedSectionBoundary(
            orderedEnvironments,
            index,
            (candidate) => candidate.pinned,
          );
          return (
            <Fragment key={environment.environmentId}>
              {showPinnedBreak ? <MenuSeparator /> : null}
              <MenuCheckboxItem
                data-pin-item-id={environment.environmentId}
                checked={checked}
                closeOnClick={false}
                onCheckedChange={(nextChecked) => {
                  const next = new Set(selectedEnvironments.map((entry) => entry.environmentId));
                  if (nextChecked) next.add(environment.environmentId);
                  else next.delete(environment.environmentId);
                  onSelectionChange(next.size === environments.length ? null : next);
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span dir="auto" className="min-w-0 flex-1 truncate">
                    {environment.label}
                  </span>
                  {showUsageStatus ? (
                    <span
                      className={cn(
                        "shrink-0 text-xs text-muted-foreground",
                        environment.error !== null && "text-destructive",
                      )}
                    >
                      {status}
                    </span>
                  ) : null}
                  <ProjectPinButton
                    name={environment.label}
                    pinned={environment.pinned}
                    shortcutLabel={pinShortcutLabel}
                    onToggle={() =>
                      setEnvironmentPinned(environment.environmentId, !environment.pinned)
                    }
                  />
                </span>
              </MenuCheckboxItem>
            </Fragment>
          );
        })}
        {environments.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            <T>No environments connected.</T>
          </p>
        ) : null}
        {showUsageStatus && isPartial ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            <T>Totals are partial while selected environments scan.</T>
          </p>
        ) : null}
        {showUsageStatus ? (
          <UsageCoverageNotice
            environments={selectedEnvironments}
            duplicateSources={duplicateSources}
            contractMismatches={contractMismatches}
          />
        ) : null}
        <MenuSeparator />
        <MenuItem onClick={onOpenModelPrices}>
          <SlidersHorizontalIcon aria-hidden />
          <T>Model prices</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function UsageProviderFilter({
  hiddenProviders,
  onChange,
}: {
  readonly hiddenProviders: ReadonlySet<UsageProviderKind>;
  readonly onChange: (hiddenProviders: readonly UsageProviderKind[]) => void;
}) {
  const gt = useGT();
  const visible = PROVIDER_ORDER.filter((provider) => !hiddenProviders.has(provider));
  const label =
    visible.length === PROVIDER_ORDER.length
      ? gt`All providers`
      : visible.length === 0
        ? gt`No providers`
        : visible.length === 1
          ? PROVIDER_PRESENTATION[visible[0]!].label
          : gt`${plural(
              { count: visible.length },
              {
                one: part`${{ count: visible.length }} providers`,
                other: part`${{ count: visible.length }} providers`,
              },
            )}`;

  return (
    <Menu>
      <MenuTrigger
        render={<Button size="compact" variant="ghost-muted" />}
        className="min-w-0 shrink"
      >
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDownIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuCheckboxItem
          checked={hiddenProviders.size === 0}
          closeOnClick={false}
          onCheckedChange={(checked) => onChange(checked ? [] : PROVIDER_ORDER)}
        >
          <T>All providers</T>
        </MenuCheckboxItem>
        <MenuSeparator />
        {PROVIDER_ORDER.map((provider) => (
          <MenuCheckboxItem
            key={provider}
            checked={!hiddenProviders.has(provider)}
            closeOnClick={false}
            onCheckedChange={(checked) =>
              onChange(
                PROVIDER_ORDER.filter((entry) =>
                  entry === provider ? !checked : hiddenProviders.has(entry),
                ),
              )
            }
          >
            <span className="flex min-w-0 items-center gap-2">
              <ProviderMark provider={provider} className="size-3.5" />
              <span className="truncate">{PROVIDER_PRESENTATION[provider].label}</span>
            </span>
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

function UsageSkeleton() {
  const gt = useGT();
  return (
    <div className="flex flex-col gap-4">
      <SettingsGroup divided={false} className="flex flex-col gap-6 p-5">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="ms-12 flex flex-col gap-1">
          <Skeleton className="h-56" />
          <Skeleton className="h-4" />
        </div>
      </SettingsGroup>

      <SettingsGroup divided={false} className="flex flex-col gap-2 px-2 pt-4 pb-2">
        <div className="flex items-center justify-between gap-3 ps-3 pe-2">
          <h2 className="text-sm font-medium text-foreground">
            <T>Breakdown</T>
          </h2>
          <Skeleton shape="pill" className="h-8 w-44" />
        </div>
        <Skeleton className="h-64" />
      </SettingsGroup>

      <SettingsGroup divided={false} className="p-5">
        <MetricSkeletons
          labels={[
            gt`Processed tokens`,
            gt`Cached input`,
            gt`Uncached input`,
            gt({ context: "output tokens" })`Output`,
            gt`Cache savings`,
          ]}
        />
      </SettingsGroup>
    </div>
  );
}

function MetricSkeletons({ labels }: { readonly labels: readonly string[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-1 md:grid-cols-5">
      {labels.map((label) => (
        <div key={label} className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{label}</span>
          <Skeleton className="h-6 w-16" />
        </div>
      ))}
    </div>
  );
}
