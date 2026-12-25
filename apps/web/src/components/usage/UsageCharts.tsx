import type { UsageProviderKind } from "@t3tools/contracts/usage";
import {
  formatCount,
  formatPercent,
  formatTokens,
  formatUsd,
  formatUsdTick,
} from "@t3tools/shared/usageFormat";
import { formatCacheSavings } from "@t3tools/shared/usageFormatCopy";
import type { MergedUsage } from "@t3tools/shared/usageMerge";
import { InfoIcon } from "lucide-react";
import { T, Var, part, plural, useGT, useLocale, useMessages } from "gt-react";
import { type ReactNode, useState } from "react";

import { cn } from "../../lib/utils";
import { SettingsGroup } from "../settings/SettingsGroup";
import { InlineButton } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  chartPeriods,
  periodTotal,
  SeriesDot,
  UsageChart,
  useChartPeriodLabels,
  type UsageChartWindow,
  type UsageSeries,
} from "./UsageChart";
import { cacheHitRate, costPerMillionTokens, figureClass } from "./usageBreakdown";
import { cacheHitSeries, modelSeries, type ChartedModel } from "./usageSeries";

/** One measure: its total, and how it moved. Hovering any card reads that period on all of them. */
function UsageChartCard({
  title,
  total,
  note,
  loading,
  hoverIndex,
  window,
  format,
  ...chart
}: Omit<Parameters<typeof UsageChart>[0], "size" | "caption"> & {
  readonly title: string;
  readonly total: string;
  readonly note?: ReactNode;
  readonly loading: boolean;
}) {
  const labels = useChartPeriodLabels(window);
  const period = hoverIndex === null ? undefined : chartPeriods(window)[hoverIndex];
  const measured =
    hoverIndex !== null &&
    chart.series.some((entry) => (entry.values[hoverIndex] ?? null) !== null);
  const figure =
    hoverIndex === null || period === undefined
      ? total
      : measured
        ? format(periodTotal(chart.series, hoverIndex))
        : "-";
  return (
    <SettingsGroup divided={false} className="flex min-w-0 flex-col gap-4 px-4 pt-3.5 pb-3">
      <div className="flex flex-col gap-0.5 ps-1">
        <h3 className="text-xs text-muted-foreground">{title}</h3>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className={cn("text-xl font-semibold text-foreground", figureClass(loading))}>
            {figure}
          </p>
          <div className={cn("text-xs text-muted-foreground", figureClass(loading))}>
            {period === undefined ? note : labels.full(period)}
          </div>
        </div>
      </div>
      <UsageChart
        {...chart}
        size="card"
        caption={title}
        window={window}
        format={format}
        hoverIndex={hoverIndex}
      />
    </SettingsGroup>
  );
}

function UsageLegend({ series }: { readonly series: readonly UsageSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
      {series.map((entry) => (
        <li key={entry.key} className="flex min-w-0 items-center gap-1.5">
          <SeriesDot color={entry.color} />
          <span className="min-w-0 wrap-anywhere">{entry.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function UsageCharts({
  merged,
  charted,
  chartWindow,
  windowLabel,
  loadingPartial,
  loadingProviders,
}: {
  readonly merged: MergedUsage;
  readonly charted: readonly ChartedModel[];
  readonly chartWindow: UsageChartWindow;
  readonly windowLabel: string;
  readonly loadingPartial: boolean;
  readonly loadingProviders: ReadonlySet<UsageProviderKind>;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const seriesOf = (measure: Parameters<typeof modelSeries>[0]["measure"]) =>
    modelSeries({
      usage: merged,
      window: chartWindow,
      charted,
      measure,
      otherLabel: gt`Other`,
      loadingProviders,
    });
  const cost = seriesOf("costUsd");
  const cacheHitLabel = gt`Cache hit`;
  const hitRate = cacheHitRate(merged);
  const perMillion = costPerMillionTokens({
    ...merged,
    unpricedTokens: merged.models.reduce((sum, model) => sum + model.unpricedTokens, 0),
    unpricedRecords: merged.costQuality.unpricedShare * merged.records,
  });
  const unpricedShare = formatPercent(merged.costQuality.unpricedShare, undefined, locale);
  const shared = {
    window: chartWindow,
    loading: loadingPartial,
    hoverIndex,
    onHoverIndexChange: setHoverIndex,
  };

  return (
    <section className="flex flex-col gap-3">
      <h2 className="sr-only">
        <T>Usage</T>
      </h2>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-1 text-xs text-muted-foreground">
        <span>{windowLabel}</span>
        <UsageLegend series={cost} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <UsageChartCard
          {...shared}
          title={gt`Cost`}
          total={formatUsd(merged.costUsd, locale)}
          note={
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
          }
          series={cost}
          format={(value) => formatUsd(value, locale)}
          formatTick={(value, step) => formatUsdTick(value, step, locale)}
          minStep={0.01}
        />
        <UsageChartCard
          {...shared}
          title={gt`Tokens`}
          total={formatTokens(merged.totalTokens, locale)}
          note={
            perMillion === null ? null : (
              <>
                {gt`Per 1M tokens`} {formatUsd(perMillion, locale)}
              </>
            )
          }
          series={seriesOf("totalTokens")}
          format={(value) => formatTokens(value, locale)}
          formatTick={(value) => formatTokens(value, locale)}
          minStep={1}
        />
        <UsageChartCard
          {...shared}
          title={gt`Requests`}
          total={formatCount(merged.records, locale)}
          note={gt`${plural(
            { count: merged.sessions },
            {
              one: part`${{ formatted: formatCount(merged.sessions, locale) }} session`,
              other: part`${{ formatted: formatCount(merged.sessions, locale) }} sessions`,
            },
          )}`}
          series={seriesOf("records")}
          format={(value) => formatCount(value, locale)}
          formatTick={(value, step) =>
            step < 10_000 ? formatCount(value, locale) : formatTokens(value, locale)
          }
          minStep={1}
        />
        <UsageChartCard
          {...shared}
          kind="line"
          title={cacheHitLabel}
          total={hitRate === null ? "-" : formatPercent(hitRate, undefined, locale)}
          note={
            <>
              {gt`Cache savings`} {formatCacheSavings(merged.costQuality, m, locale)}
            </>
          }
          series={[
            cacheHitSeries({
              usage: merged,
              window: chartWindow,
              label: cacheHitLabel,
              loading: loadingPartial,
            }),
          ]}
          format={(value) => formatPercent(value, undefined, locale)}
          formatTick={(value) => formatPercent(value, 0, locale)}
        />
      </div>
    </section>
  );
}
