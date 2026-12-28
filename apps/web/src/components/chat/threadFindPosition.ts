import type { ThreadFindStart } from "./threadFind";
import { collectThreadFindRanges, findMatchRect } from "./threadFindHighlights";
import { timelineTopInset } from "./timelineScrollAnchoring";

export function readThreadFindPosition(
  container: HTMLElement,
  query: string,
  resolveEntry: (rowId: string) => string | undefined,
  contentInsetEndAdjustment: number,
): ThreadFindStart | undefined {
  const viewport = container.getBoundingClientRect();
  const top = viewport.top + timelineTopInset(container);
  for (const row of container.querySelectorAll<HTMLElement>("[data-timeline-row-id]")) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom <= top || rect.top >= viewport.bottom - contentInsetEndAdjustment) continue;
    const rowId = row.dataset.timelineRowId;
    const entryId = rowId ? resolveEntry(rowId) : undefined;
    if (!entryId) continue;
    if (entryId !== rowId) return { entryId, occurrence: 0 };
    const matches = collectThreadFindRanges(row, query);
    const next = matches.find((match) => findMatchRect(match.range, row).bottom > top);
    return { entryId, occurrence: next?.occurrence ?? matches.length };
  }
  return undefined;
}
