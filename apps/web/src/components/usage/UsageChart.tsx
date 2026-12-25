import { T, useGT, useLocale, useMessages } from "gt-react";
import { useLayoutEffect, useRef, useState } from "react";

import { formatDayShort, formatHourShort } from "@t3tools/shared/usageFormat";
import { formatRelativeHourShort } from "@t3tools/shared/usageFormatCopy";
import { cn } from "~/lib/utils";
import { observeResize } from "~/lib/observeResize";

const VIEW_WIDTH = 400;
const MAX_BAR_WIDTH = 20;
const BAR_RADIUS = 2.5;
const SEGMENT_GAP = 2;
const PLOT_TOP = 8;
const MAX_PERIOD_LABELS = 6;

/** The plot's height in CSS pixels, which is also its viewBox height, so vertical units are pixels. */
const PLOT_SIZE = {
  card: { height: 144, className: "h-36", ticks: 3 },
  dialog: { height: 224, className: "h-56", ticks: 4 },
} as const;

/** The periods a chart plots and how they read. */
export interface UsageChartWindow {
  readonly days: readonly string[];
  readonly hours: readonly string[];
  readonly resolution: "day" | "hour";
  readonly timeZone: string;
  readonly referenceTime: string | undefined;
  readonly hour12: boolean;
}

export interface UsageSeries {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly loading: boolean;
  /** One value per period; `null` where the period has nothing to measure. */
  readonly values: readonly (number | null)[];
}

/** Bars stack amounts from zero. A line plots a share up to 100%, from the floor its data needs. */
type UsageChartKind = "bars" | "line";

interface ChartScale {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly ticks: readonly number[];
  readonly labeled: boolean;
}

export function chartPeriods(window: UsageChartWindow): readonly string[] {
  return window.resolution === "hour" ? window.hours : window.days;
}

export function useChartPeriodLabels(window: UsageChartWindow) {
  const locale = useLocale();
  const m = useMessages();
  const { resolution, timeZone, hour12, referenceTime } = window;
  const axis = (period: string) =>
    resolution === "hour"
      ? formatHourShort(period, timeZone, hour12, locale)
      : formatDayShort(period, locale);
  const full = (period: string) =>
    resolution === "hour" && referenceTime !== undefined
      ? formatRelativeHourShort(period, referenceTime, timeZone, hour12, m, locale)
      : axis(period);
  return { axis, full };
}

export function periodTotal(series: readonly UsageSeries[], index: number): number {
  return series.reduce((sum, { values }) => sum + (values[index] ?? 0), 0);
}

function barScale(peak: number, count: number, minStep: number, loading: boolean): ChartScale {
  if (peak <= 0) {
    return loading
      ? {
          min: 0,
          max: count,
          step: 1,
          ticks: Array.from({ length: count + 1 }, (_, index) => index),
          labeled: false,
        }
      : { min: 0, max: 0, step: 1, ticks: [0], labeled: true };
  }

  const rawStep = peak / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = Math.max(
    (normalized > 5 ? 10 : normalized > 2 ? 5 : normalized > 1 ? 2 : 1) * magnitude,
    minStep,
  );
  const max = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= max + step * 1e-6; value += step) ticks.push(value);
  return { min: 0, max, step, ticks, labeled: true };
}

function shareScale(values: readonly (number | null)[]): ChartScale {
  const lowest = values.reduce<number>((low, value) => Math.min(low, value ?? 1), 1);
  // Tenths, with room under the lowest point so the line never sits on the frame.
  const min = Math.min(0.8, Math.max(0, Math.floor(lowest * 10 - 0.5) / 10));
  return { min, max: 1, step: (1 - min) / 2, ticks: [min, (1 + min) / 2, 1], labeled: true };
}

function barPaths(
  series: readonly UsageSeries[],
  periodCount: number,
  toY: (value: number) => number,
) {
  const slotWidth = VIEW_WIDTH / Math.max(1, periodCount);
  const barWidth = Math.min(slotWidth * 0.68, MAX_BAR_WIDTH);
  return series.map((entry, depth) => {
    const path = entry.values
      .map((value, index) => {
        if (value === null || value <= 0) return "";
        const base = periodTotal(series.slice(0, depth), index);
        const isTop = periodTotal(series.slice(depth + 1), index) <= 0;
        const top = toY(base + value);
        const full = toY(base);
        const bottom = base > 0 && full - top > SEGMENT_GAP * 2 ? full - SEGMENT_GAP : full;
        const x = index * slotWidth + (slotWidth - barWidth) / 2;
        const radius = isTop ? Math.min(BAR_RADIUS, barWidth / 2, Math.max(0, bottom - top)) : 0;
        const [left, right] = [x.toFixed(2), (x + barWidth).toFixed(2)];
        const shoulder = (top + radius).toFixed(2);
        const y = top.toFixed(2);
        return `M${left},${bottom.toFixed(2)} V${shoulder} Q${left},${y} ${(x + radius).toFixed(2)},${y} H${(x + barWidth - radius).toFixed(2)} Q${right},${y} ${right},${shoulder} V${bottom.toFixed(2)} Z`;
      })
      .join("");
    return { key: entry.key, color: entry.color, loading: entry.loading, path };
  });
}

/** Points between two gaps have no line to sit on, so they are drawn as dots. */
function linePaths(values: readonly (number | null)[], toY: (value: number) => number) {
  const slotWidth = VIEW_WIDTH / Math.max(1, values.length);
  let line = "";
  let dots = "";
  values.forEach((value, index) => {
    if (value === null) return;
    const point = `${((index + 0.5) * slotWidth).toFixed(2)},${toY(value).toFixed(2)}`;
    const follows = (values[index - 1] ?? null) !== null;
    if (follows) line += `L${point}`;
    else if ((values[index + 1] ?? null) === null) dots += `M${point}h0`;
    else line += `M${point}`;
  });
  return { line, dots };
}

function UsageChartTooltip({
  tooltipRef,
  label,
  index,
  kind,
  series,
  format,
}: {
  readonly tooltipRef: React.Ref<HTMLDivElement>;
  readonly label: string;
  readonly index: number;
  readonly kind: UsageChartKind;
  readonly series: readonly UsageSeries[];
  readonly format: (value: number) => string;
}) {
  const valueOf = (entry: UsageSeries) => entry.values[index] ?? 0;
  const only = series.length === 1 ? series[0] : undefined;
  const hasValue =
    kind === "bars" || series.some((entry) => (entry.values[index] ?? null) !== null);
  const listed =
    only !== undefined
      ? []
      : series
          .filter((entry) => valueOf(entry) > 0 || entry.loading)
          .toSorted((left, right) => valueOf(right) - valueOf(left));
  return (
    <div
      ref={tooltipRef}
      className="pointer-events-none absolute z-10 min-w-36 max-w-full rounded-xl border border-border/50 bg-popover px-2.5 py-2 text-xs shadow-lg"
      style={{
        left: "var(--usage-tooltip-left, 0px)",
        top: "var(--usage-tooltip-top, 0px)",
      }}
    >
      <div className="flex items-center justify-between gap-4 font-medium">
        <span className="text-foreground">{label}</span>
        <span
          className={cn(
            "tabular-nums",
            series.some((entry) => entry.loading) ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {hasValue ? format(periodTotal(series, index)) : "-"}
        </span>
      </div>
      {listed.map((entry) => (
        <div key={entry.key} className="mt-1 flex items-center justify-between gap-4">
          <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <SeriesDot color={entry.color} />
            <span className="truncate">{entry.label}</span>
          </span>
          <span
            className={cn(
              "tabular-nums",
              entry.loading ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {format(valueOf(entry))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function SeriesDot({ color }: { readonly color: string }) {
  return (
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
  );
}

function UsageChartPlot({
  size,
  periodCount,
  hoverIndex,
  onHoverIndexChange,
  tooltip,
  children,
}: {
  readonly size: keyof typeof PLOT_SIZE;
  readonly periodCount: number;
  readonly hoverIndex: number | null;
  readonly onHoverIndexChange: (index: number | null) => void;
  /** Shown while the pointer is on this plot, not when another chart shares its hover. */
  readonly tooltip: Omit<Parameters<typeof UsageChartTooltip>[0], "tooltipRef"> | null;
  readonly children: React.ReactNode;
}) {
  const { height, className } = PLOT_SIZE[size];
  const plotRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverPositionRef = useRef<{ x: number; y: number } | null>(null);
  const [hasPointer, setHasPointer] = useState(false);
  const slotWidth = VIEW_WIDTH / Math.max(1, periodCount);

  const positionTooltip = () => {
    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    const hoverPosition = hoverPositionRef.current;
    if (plot === null || tooltip === null || hoverPosition === null) return;

    const gap = 12;
    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;
    const plotWidth = plot.clientWidth;
    const plotHeight = plot.clientHeight;
    const preferredLeft =
      hoverPosition.x + gap + tooltipWidth <= plotWidth
        ? hoverPosition.x + gap
        : hoverPosition.x - gap - tooltipWidth;
    const preferredTop =
      hoverPosition.y + gap + tooltipHeight <= plotHeight
        ? hoverPosition.y + gap
        : hoverPosition.y - gap - tooltipHeight;
    const left = Math.min(Math.max(0, preferredLeft), Math.max(0, plotWidth - tooltipWidth));
    const top = Math.min(Math.max(0, preferredTop), Math.max(0, plotHeight - tooltipHeight));
    plot.style.setProperty("--usage-tooltip-left", `${left}px`);
    plot.style.setProperty("--usage-tooltip-top", `${top}px`);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- positions the hover tooltip through plot CSS variables before paint and on ResizeObserver
  useLayoutEffect(() => {
    if (!hasPointer || hoverIndex === null) return;
    positionTooltip();

    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    if (plot === null || tooltip === null) return;

    return observeResize([plot, tooltip], positionTooltip);
  }, [hasPointer, hoverIndex, positionTooltip]);

  const handleMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const plot = plotRef.current;
    if (plot === null || periodCount === 0) return;
    const bounds = plot.getBoundingClientRect();
    if (bounds.width === 0) return;
    const localX = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left));
    const localY = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top));
    hoverPositionRef.current = { x: localX, y: localY };
    positionTooltip();
    setHasPointer(true);
    onHoverIndexChange(
      Math.min(periodCount - 1, Math.floor((localX / bounds.width) * periodCount)),
    );
  };

  return (
    <div
      ref={plotRef}
      className={cn("relative min-w-0 flex-1", className)}
      onMouseMove={handleMove}
      onMouseLeave={() => {
        hoverPositionRef.current = null;
        setHasPointer(false);
        onHoverIndexChange(null);
      }}
    >
      <svg
        className="h-full w-full overflow-visible"
        viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
        preserveAspectRatio="none"
        aria-hidden
      >
        {hoverIndex === null ? null : (
          <rect
            x={hoverIndex * slotWidth}
            y={0}
            width={slotWidth}
            height={height}
            fill="currentColor"
            className="text-accent"
          />
        )}
        {children}
      </svg>

      {hasPointer && tooltip !== null ? (
        <UsageChartTooltip {...tooltip} tooltipRef={tooltipRef} />
      ) : null}
    </div>
  );
}

export function UsageChart({
  caption,
  size,
  kind = "bars",
  series,
  window,
  format,
  formatTick,
  minStep = 0,
  hoverIndex: requestedHoverIndex,
  onHoverIndexChange,
}: {
  readonly caption: string;
  readonly size: keyof typeof PLOT_SIZE;
  readonly kind?: UsageChartKind;
  /** Stacked in order, the first on the baseline. */
  readonly series: readonly UsageSeries[];
  readonly window: UsageChartWindow;
  readonly format: (value: number) => string;
  readonly formatTick: (value: number, step: number) => string;
  /** The smallest step whose labels still differ. */
  readonly minStep?: number;
  readonly hoverIndex: number | null;
  readonly onHoverIndexChange: (index: number | null) => void;
}) {
  const gt = useGT();
  const labels = useChartPeriodLabels(window);
  const periods = chartPeriods(window);
  const { height, className: plotHeight, ticks: tickCount } = PLOT_SIZE[size];
  // The window can shrink while a period is hovered.
  const hoverIndex =
    requestedHoverIndex !== null && requestedHoverIndex < periods.length
      ? requestedHoverIndex
      : null;

  const scale =
    kind === "line"
      ? shareScale(series.flatMap((entry) => entry.values))
      : barScale(
          periods.reduce((peak, _, index) => Math.max(peak, periodTotal(series, index)), 0),
          tickCount,
          minStep,
          series.some((entry) => entry.loading),
        );
  const span = scale.max - scale.min;
  const toY = (value: number) =>
    span === 0 ? height : height - ((value - scale.min) / span) * (height - PLOT_TOP);
  const labelEvery = Math.max(1, Math.ceil(periods.length / MAX_PERIOD_LABELS));
  const seriesClassName = (loading: boolean) =>
    cn("transition-opacity", loading && "opacity-40 delay-150");

  return (
    <div className="@container/usage-chart flex flex-col gap-2">
      <div className="flex gap-2">
        <div aria-hidden className={cn("relative w-10 shrink-0", plotHeight)}>
          {scale.labeled
            ? scale.ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute end-0 -translate-y-1/2 text-2xs text-muted-foreground tabular-nums"
                  style={{ top: `${(toY(tick) / height) * 100}%` }}
                >
                  {kind === "bars" && tick === 0 ? "0" : formatTick(tick, scale.step)}
                </span>
              ))
            : null}
        </div>

        <UsageChartPlot
          size={size}
          periodCount={periods.length}
          hoverIndex={hoverIndex}
          onHoverIndexChange={onHoverIndexChange}
          tooltip={
            hoverIndex === null
              ? null
              : {
                  label: labels.full(periods[hoverIndex]!),
                  index: hoverIndex,
                  kind,
                  series,
                  format,
                }
          }
        >
          {scale.ticks.map((tick) => (
            <line
              key={tick}
              x1={0}
              x2={VIEW_WIDTH}
              y1={toY(tick)}
              y2={toY(tick)}
              stroke="currentColor"
              strokeWidth={1}
              className="text-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {kind === "line"
            ? series.map((entry) => {
                const { line, dots } = linePaths(entry.values, toY);
                return (
                  <g
                    key={entry.key}
                    className={seriesClassName(entry.loading)}
                    fill="none"
                    stroke={entry.color}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={line} strokeWidth={2} vectorEffect="non-scaling-stroke" />
                    <path d={dots} strokeWidth={8} vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })
            : barPaths(series, periods.length, toY).map(({ key, color, loading, path }) => (
                <path key={key} d={path} className={seriesClassName(loading)} fill={color} />
              ))}
        </UsageChartPlot>
      </div>

      <div aria-hidden className="relative ms-12 h-4 text-2xs text-muted-foreground tabular-nums">
        {periods.map((period, index) =>
          index % labelEvery === 0 ? (
            <span
              key={period}
              className={cn(
                "absolute -translate-x-1/2 whitespace-nowrap",
                (index / labelEvery) % 2 === 1 && "hidden @md/usage-chart:block",
              )}
              style={{ left: `${((index + 0.5) / periods.length) * 100}%` }}
            >
              {labels.axis(period)}
            </span>
          ) : null,
        )}
      </div>

      {/* The plot and its axes are hover-only; this carries the same figures for screen readers.
          sr-only sits on a wrapper: Firefox does not clip a table's caption by the table's own box. */}
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{window.resolution === "hour" ? gt`Hour` : gt`Day`}</th>
              {series.map((entry) => (
                <th key={entry.key} scope="col">
                  {entry.label}
                </th>
              ))}
              {series.length > 1 ? (
                <th scope="col">
                  <T>Total</T>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {periods.map((period, index) => (
              <tr key={period}>
                <th scope="row">{labels.full(period)}</th>
                {series.map((entry) => {
                  const value = entry.values[index] ?? (kind === "bars" ? 0 : null);
                  return <td key={entry.key}>{value === null ? "-" : format(value)}</td>;
                })}
                {series.length > 1 ? <td>{format(periodTotal(series, index))}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
