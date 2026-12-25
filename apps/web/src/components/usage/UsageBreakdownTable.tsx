import type { UsageProviderKind } from "@t3tools/contracts/usage";
import {
  formatCount,
  formatDayShort,
  formatPercent,
  formatTokens,
  formatUsd,
} from "@t3tools/shared/usageFormat";
import {
  addTokens,
  isModelCostUnknown,
  NO_TOKENS,
  usageModelKey,
  type DailyTotals,
  type HourlyTotals,
  type MergedUsage,
  type ModelTotals,
} from "@t3tools/shared/usageMerge";
import { T, part, plural, useGT, useLocale } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "../../lib/utils";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { SettingsGroup } from "../settings/SettingsGroup";
import { Button, InlineButton } from "../ui/button";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { SeriesDot, type UsageChartWindow } from "./UsageChart";
import {
  breakdownHourLabel,
  cacheHitRate,
  figureClass,
  modelShare,
  sortModelsByTokens,
} from "./usageBreakdown";
import { PROVIDER_PRESENTATION, rankProvidersByMetric } from "./usageProviders";
import { modelColor, type ChartedModel } from "./usageSeries";

type BreakdownView = "provider" | "model" | "time";

const MODELS_PER_PROVIDER = 5;
const ROWS_SHOWN = 14;

export function ProviderMark({
  provider,
  className,
}: {
  readonly provider: UsageProviderKind;
  readonly className: string;
}) {
  const presentation = PROVIDER_PRESENTATION[provider];
  return (
    <ProviderInstanceIcon
      driverKind={presentation.driverKind}
      displayName={presentation.label}
      iconClassName={className}
    />
  );
}

function ShareCell({ share, color }: { readonly share: number | null; readonly color: string }) {
  const locale = useLocale();
  if (share === null) return null;
  return (
    <span className="flex items-center justify-end gap-2.5">
      <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <span
          className="block h-full rounded-full"
          style={{
            width: share > 0 ? `max(0.375rem, ${share * 100}%)` : 0,
            backgroundColor: color,
          }}
        />
      </span>
      <span className="w-13">{formatPercent(share, undefined, locale)}</span>
    </span>
  );
}

function ExpandRow({
  colSpan,
  className,
  onExpand,
  children,
}: {
  readonly colSpan: number;
  readonly className?: string;
  readonly onExpand: () => void;
  readonly children: ReactNode;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className={cn("py-1 text-start", className)}>
        <Button size="compact" variant="ghost-muted" onClick={onExpand}>
          {children}
          <ChevronDownIcon aria-hidden />
        </Button>
      </td>
    </tr>
  );
}

export function UsageBreakdownTable({
  merged,
  charted,
  metric,
  providers,
  loadingProviders,
  loadingPartial,
  chartWindow: { hours, resolution, timeZone, hour12 },
  metricTitle,
  onSelectMetric,
  onSelectModel,
}: {
  readonly merged: MergedUsage;
  readonly charted: readonly ChartedModel[];
  readonly metric: "tokens" | "cost";
  readonly providers: readonly UsageProviderKind[];
  readonly loadingProviders: ReadonlySet<UsageProviderKind>;
  readonly loadingPartial: boolean;
  readonly chartWindow: UsageChartWindow;
  readonly metricTitle: (metric: "tokens" | "cost") => string;
  readonly onSelectMetric: (metric: "tokens" | "cost") => void;
  readonly onSelectModel: (key: string) => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const hourly = resolution === "hour";
  const [view, setView] = useState<BreakdownView>("provider");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const expand = (key: string) => setExpanded(new Set([...expanded, key]));

  const models = metric === "tokens" ? sortModelsByTokens(merged.models) : merged.models;
  const format = (entry: { readonly costUsd: number; readonly totalTokens: number }) =>
    metric === "tokens"
      ? formatTokens(entry.totalTokens, locale)
      : formatUsd(entry.costUsd, locale);
  const amountClass = (column: "tokens" | "cost") =>
    column === metric ? "text-foreground" : "text-muted-foreground";
  const hitRate = (tokens: Parameters<typeof cacheHitRate>[0]) => {
    const rate = cacheHitRate(tokens);
    return rate === null ? "-" : formatPercent(rate, undefined, locale);
  };
  const metricHeadings = (
    <>
      {(["tokens", "cost"] as const).map((column) => (
        <th
          key={column}
          aria-sort={view !== "time" && column === metric ? "descending" : undefined}
          className="py-2 ps-3 font-normal last:pe-3 sm:ps-6"
        >
          <InlineButton
            tone={column === metric ? "default" : "muted"}
            aria-pressed={column === metric}
            title={metricTitle(column)}
            onClick={() => onSelectMetric(column)}
          >
            {view !== "time" && column === metric ? (
              <ChevronDownIcon className="size-3" aria-hidden />
            ) : null}
            {column === "tokens" ? gt`Tokens` : gt`Cost`}
          </InlineButton>
        </th>
      ))}
    </>
  );

  const modelRow = (model: ModelTotals, nested: boolean) => {
    const key = usageModelKey(model);
    const color = modelColor(charted, key);
    const figures = figureClass(loadingProviders.has(model.provider));
    return (
      <tr
        key={key}
        className="relative text-end text-muted-foreground tabular-nums hover:bg-muted/50 has-focus-visible:bg-muted/50"
      >
        <td className={cn("rounded-s-lg py-2.5 text-start", nested ? "ps-4" : "ps-3")}>
          <button
            type="button"
            onClick={() => onSelectModel(key)}
            className={cn(
              "flex items-center text-start text-foreground outline-none after:absolute after:inset-0",
              nested ? "gap-3.5" : "gap-2.5",
            )}
          >
            <SeriesDot color={color} />
            {nested ? null : <ProviderMark provider={model.provider} className="size-4" />}
            <span className="min-w-0 wrap-anywhere">{model.model}</span>
          </button>
        </td>
        <td className={cn("hidden py-2.5 ps-6 lg:table-cell", figures)}>
          <ShareCell share={modelShare(model, metric)} color={color} />
        </td>
        <td className={cn("hidden py-2.5 ps-6 whitespace-nowrap sm:table-cell", figures)}>
          {formatCount(model.records, locale)}
        </td>
        <td className={cn("hidden py-2.5 ps-6 whitespace-nowrap md:table-cell", figures)}>
          {hitRate(model.tokens)}
        </td>
        <td className={cn("py-2.5 ps-3 whitespace-nowrap sm:ps-6", amountClass("tokens"), figures)}>
          {formatTokens(model.totalTokens, locale)}
        </td>
        <td
          className={cn(
            "rounded-e-lg py-2.5 ps-3 pe-3 whitespace-nowrap sm:ps-6",
            amountClass("cost"),
            figures,
          )}
        >
          {isModelCostUnknown(model) ? (
            <span className="text-muted-foreground">
              <T>Unpriced</T>
            </span>
          ) : (
            formatUsd(model.costUsd, locale)
          )}
        </td>
      </tr>
    );
  };

  const providerGroups = rankProvidersByMetric(providers, merged.providers, metric).map(
    (provider) => {
      const totals = merged.providers.find((entry) => entry.provider === provider);
      const awaitingData =
        loadingProviders.has(provider) &&
        (totals === undefined || (totals.totalTokens === 0 && totals.costUsd === 0));
      const figures = figureClass(loadingProviders.has(provider));
      const own = models.filter((model) => model.provider === provider);
      const limit = providers.length === 1 ? ROWS_SHOWN : MODELS_PER_PROVIDER;
      // A lone hidden row costs as much space as the control that would reveal it.
      const shownModels =
        expanded.has(provider) || own.length <= limit + 1 ? own : own.slice(0, limit);
      const sessions = totals?.sessions ?? 0;
      const formatted = formatCount(sessions, locale);
      const summary = "font-normal whitespace-nowrap text-muted-foreground";
      return (
        <tbody key={provider} className="border-border/50 not-last:border-b">
          <tr className="text-end font-medium text-foreground tabular-nums">
            <th scope="rowgroup" className="py-2.5 ps-3 text-start font-medium">
              <span className="flex items-center gap-2.5">
                <ProviderMark provider={provider} className="size-4" />
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  {PROVIDER_PRESENTATION[provider].label}
                  {awaitingData ? null : (
                    <span className={cn("text-xs font-normal text-muted-foreground", figures)}>
                      {gt`${plural(
                        { count: sessions },
                        {
                          one: part`${{ formatted }} session`,
                          other: part`${{ formatted }} sessions`,
                        },
                      )}`}
                    </span>
                  )}
                </span>
              </span>
            </th>
            <td className={cn("hidden py-2.5 ps-6 lg:table-cell", summary, figures)}>
              <ShareCell
                share={
                  awaitingData
                    ? null
                    : metric === "cost"
                      ? (totals?.costShare ?? 0)
                      : (totals?.tokenShare ?? 0)
                }
                color={PROVIDER_PRESENTATION[provider].color}
              />
            </td>
            <td className={cn("hidden py-2.5 ps-6 sm:table-cell", summary, figures)}>
              {awaitingData || !totals ? "-" : formatCount(totals.records, locale)}
            </td>
            <td className={cn("hidden py-2.5 ps-6 md:table-cell", summary, figures)}>
              {hitRate(own.map((model) => model.tokens).reduce(addTokens, NO_TOKENS))}
            </td>
            <td
              className={cn(
                "py-2.5 ps-3 whitespace-nowrap sm:ps-6",
                amountClass("tokens"),
                figures,
              )}
            >
              {awaitingData || !totals ? "-" : formatTokens(totals.totalTokens, locale)}
            </td>
            <td
              className={cn(
                "py-2.5 ps-3 pe-3 whitespace-nowrap sm:ps-6",
                amountClass("cost"),
                figures,
              )}
            >
              {awaitingData || !totals ? "-" : formatUsd(totals.costUsd, locale)}
            </td>
          </tr>
          {shownModels.map((model) => modelRow(model, true))}
          {shownModels.length < own.length ? (
            <ExpandRow colSpan={6} className="ps-7.5" onExpand={() => expand(provider)}>
              {gt`${{ count: own.length - shownModels.length }} more`}
            </ExpandRow>
          ) : null}
        </tbody>
      );
    },
  );

  const totals: readonly (DailyTotals | HourlyTotals)[] = hourly ? merged.hourly : merged.daily;
  const periods = totals.toReversed();
  const cut = <Row,>(rows: readonly Row[], key: BreakdownView) =>
    expanded.has(key) || rows.length <= ROWS_SHOWN + 1 ? rows : rows.slice(0, ROWS_SHOWN);
  const shownPeriods = cut(periods, "time");
  const shownModels = cut(models, "model");
  const timeLabel = hourly ? gt`Hour` : gt`Day`;

  return (
    <SettingsGroup divided={false} className="flex flex-col gap-2 px-2 pt-4 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-3 ps-3 pe-2">
        <h2 className="text-sm font-medium text-foreground">
          <T>Breakdown</T>
        </h2>
        <ToggleGroup
          aria-label={gt`Usage breakdown`}
          variant="segmented"
          value={[view]}
          onValueChange={(next) => {
            const value = next[0];
            if (value === "provider" || value === "model" || value === "time") setView(value);
          }}
        >
          <Toggle value="provider">{gt`Provider`}</Toggle>
          <Toggle value="model">{gt`Model`}</Toggle>
          <Toggle value="time">{timeLabel}</Toggle>
        </ToggleGroup>
      </div>

      {view === "time" ? (
        <div
          className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          role="region"
          aria-label={gt`Usage breakdown by time`}
          tabIndex={0}
        >
          <table className="w-full text-end text-sm whitespace-nowrap text-muted-foreground tabular-nums">
            <thead className="text-xs">
              <tr>
                <th className="py-2 ps-3 text-start font-normal">{timeLabel}</th>
                {providers.map((provider) => (
                  <th key={provider} className="py-2 ps-6 font-normal">
                    <span className="inline-flex items-center gap-1.5">
                      <SeriesDot color={PROVIDER_PRESENTATION[provider].color} />
                      {PROVIDER_PRESENTATION[provider].label}
                    </span>
                  </th>
                ))}
                <th className="py-2 ps-6 font-normal">{gt`Requests`}</th>
                {metricHeadings}
              </tr>
            </thead>
            <tbody>
              {shownPeriods.map((period) => (
                <tr
                  key={"hourStart" in period ? period.hourStart : period.day}
                  className="hover:bg-muted/50"
                >
                  <th
                    scope="row"
                    className="rounded-s-lg py-2 ps-3 text-start font-normal text-foreground"
                  >
                    {"hourStart" in period
                      ? breakdownHourLabel(period.hourStart, hours, timeZone, hour12, locale)
                      : formatDayShort(period.day, locale)}
                  </th>
                  {providers.map((provider) => {
                    const entry = period.byProvider.get(provider);
                    return (
                      <td
                        key={provider}
                        className={cn("py-2 ps-6", figureClass(loadingProviders.has(provider)))}
                      >
                        {entry ? format(entry) : "-"}
                      </td>
                    );
                  })}
                  <td className={cn("py-2 ps-6", figureClass(loadingPartial))}>
                    {formatCount(period.records, locale)}
                  </td>
                  <td
                    className={cn("py-2 ps-6", amountClass("tokens"), figureClass(loadingPartial))}
                  >
                    {formatTokens(period.totalTokens, locale)}
                  </td>
                  <td
                    className={cn(
                      "rounded-e-lg py-2 ps-6 pe-3",
                      amountClass("cost"),
                      figureClass(loadingPartial),
                    )}
                  >
                    {formatUsd(period.costUsd, locale)}
                  </td>
                </tr>
              ))}
              {shownPeriods.length < periods.length ? (
                <ExpandRow colSpan={providers.length + 4} onExpand={() => expand("time")}>
                  {gt`${{ count: periods.length - shownPeriods.length }} more`}
                </ExpandRow>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-end text-xs text-muted-foreground">
              <th className="w-full py-2 ps-3 text-start font-normal">
                {view === "model" ? gt`Model` : gt`Provider`}
              </th>
              <th className="hidden py-2 ps-6 font-normal lg:table-cell">
                <T context="column heading, percentage share">Share</T>
              </th>
              <th className="hidden py-2 ps-6 font-normal sm:table-cell">{gt`Requests`}</th>
              <th className="hidden py-2 ps-6 font-normal whitespace-nowrap md:table-cell">
                {gt`Cache hit`}
              </th>
              {metricHeadings}
            </tr>
          </thead>
          {view === "provider" ? (
            providerGroups
          ) : (
            <tbody>
              {shownModels.map((model) => modelRow(model, false))}
              {shownModels.length < models.length ? (
                <ExpandRow colSpan={6} onExpand={() => expand("model")}>
                  {gt`${{ count: models.length - shownModels.length }} more`}
                </ExpandRow>
              ) : null}
            </tbody>
          )}
        </table>
      )}
    </SettingsGroup>
  );
}
