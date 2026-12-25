import type { UsageProviderKind } from "@t3tools/contracts/usage";
import {
  usageModelKey,
  type DailyTotals,
  type HourlyTotals,
  type MergedUsage,
  type ModelTotals,
} from "@t3tools/shared/usageMerge";

import { chartPeriods, type UsageChartWindow, type UsageSeries } from "./UsageChart";
import { cacheHitRate } from "./usageBreakdown";
import { PROVIDER_PRESENTATION } from "./usageProviders";

const MODELS_CHARTED = 5;
/** A provider's models share its hue in steps of lightness; a fourth step would blur into the card. */
const SHADES = [100, 64, 40] as const;
const OTHER_KEY = "other";
const OTHER_COLOR = "color-mix(in oklab, var(--foreground) 16%, var(--card))";

/** A model that the charts tell apart, or the rest of them together. */
export interface ChartedModel {
  readonly key: string;
  /** `null` for the models the charts add up as one. */
  readonly model: ModelTotals | null;
  readonly color: string;
}

type ModelMeasure = "costUsd" | "totalTokens" | "records";

/** Unpriced models cost nothing on paper, so their tokens decide whether they are worth a color. */
const weight = (model: ModelTotals) => Math.max(model.costShare, model.tokenShare);

export function chartedModels(models: readonly ModelTotals[]): readonly ChartedModel[] {
  const ranked = models
    .filter((model) => weight(model) > 0)
    .toSorted((a, b) => weight(b) - weight(a));
  // Naming one more model takes no more room than calling it "Other".
  const limit = ranked.length === MODELS_CHARTED + 1 ? ranked.length : MODELS_CHARTED;
  const byProvider = new Map<UsageProviderKind, ModelTotals[]>();
  let charted = 0;
  for (const model of ranked) {
    const own = byProvider.get(model.provider) ?? [];
    if (charted === limit || own.length === SHADES.length) continue;
    byProvider.set(model.provider, [...own, model]);
    charted += 1;
  }
  const named = [...byProvider].flatMap(([provider, own]) =>
    own.map((model, index) => ({
      key: usageModelKey(model),
      model,
      color: `color-mix(in oklab, ${PROVIDER_PRESENTATION[provider].color} ${SHADES[index]}%, var(--card))`,
    })),
  );
  return charted < ranked.length
    ? [...named, { key: OTHER_KEY, model: null, color: OTHER_COLOR }]
    : named;
}

export function modelColor(charted: readonly ChartedModel[], key: string): string {
  return charted.find((entry) => entry.key === key)?.color ?? OTHER_COLOR;
}

function totalsByPeriod(
  usage: Pick<MergedUsage, "daily" | "hourly">,
  window: UsageChartWindow,
): readonly (DailyTotals | HourlyTotals | undefined)[] {
  const totals: ReadonlyMap<string, DailyTotals | HourlyTotals> =
    window.resolution === "hour"
      ? new Map(usage.hourly.map((entry) => [entry.hourStart, entry]))
      : new Map(usage.daily.map((entry) => [entry.day, entry]));
  return chartPeriods(window).map((period) => totals.get(period));
}

export function modelSeries({
  usage,
  window,
  charted,
  measure,
  otherLabel,
  loadingProviders,
}: {
  readonly usage: Pick<MergedUsage, "daily" | "hourly">;
  readonly window: UsageChartWindow;
  readonly charted: readonly ChartedModel[];
  readonly measure: ModelMeasure;
  readonly otherLabel: string;
  readonly loadingProviders: ReadonlySet<UsageProviderKind>;
}): readonly UsageSeries[] {
  const totals = totalsByPeriod(usage, window);
  const named = charted.filter((entry) => entry.model !== null);
  return charted.map(({ key, model, color }) => ({
    key,
    label: model?.model ?? otherLabel,
    color,
    loading: model === null ? loadingProviders.size > 0 : loadingProviders.has(model.provider),
    values: totals.map((period) => {
      if (period === undefined) return 0;
      if (model !== null) return period.byModel.get(key)?.[measure] ?? 0;
      const rest = named.reduce(
        (sum, entry) => sum - (period.byModel.get(entry.key)?.[measure] ?? 0),
        period[measure],
      );
      // Subtracting floats can leave a hair of a cent behind.
      return rest > period[measure] * 1e-9 ? rest : 0;
    }),
  }));
}

export function cacheHitSeries({
  usage,
  window,
  label,
  loading,
}: {
  readonly usage: Pick<MergedUsage, "daily" | "hourly">;
  readonly window: UsageChartWindow;
  readonly label: string;
  readonly loading: boolean;
}): UsageSeries {
  return {
    key: "cache-hit",
    label,
    color: "var(--contrast-foreground)",
    loading,
    values: totalsByPeriod(usage, window).map((period) =>
      period === undefined ? null : cacheHitRate(period.tokens),
    ),
  };
}
