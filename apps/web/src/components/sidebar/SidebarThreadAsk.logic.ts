import * as DateTime from "effect/DateTime";
import type { SidebarThreadSummary } from "../../types";
import type {
  ThreadPendingUserInput,
  ThreadUserInputQuestion,
} from "@t3tools/client-runtime/state/thread-requests";

const MAX_INLINE_OPTIONS = 4;

type WaitingInput = Pick<
  SidebarThreadSummary,
  "hasPendingApprovals" | "hasPendingUserInput" | "pendingSubagentRequest"
>;

export function threadAsksItself(thread: WaitingInput): boolean {
  return thread.hasPendingApprovals || thread.hasPendingUserInput;
}

export function threadWaitsOnUser(thread: WaitingInput): boolean {
  return threadAsksItself(thread) || thread.pendingSubagentRequest != null;
}

/** The request's question when one press can answer all of it; anything longer needs the composer. */
export function inlineQuestion(request: ThreadPendingUserInput): ThreadUserInputQuestion | null {
  const [question, ...rest] = request.questions;
  if (!question || rest.length > 0 || question.multiSelect) return null;
  if (request.responseCapability === "not_resumable") return null;
  if (question.options.length === 0 || question.options.length > MAX_INLINE_OPTIONS) return null;
  return question;
}

type AskedInput = Pick<
  SidebarThreadSummary,
  "id" | "environmentId" | "createdAt" | "latestRun" | "source"
>;

function askedAt(thread: AskedInput): number {
  const request = thread.source.pendingRuntimeRequest;
  if (request) return DateTime.toEpochMillis(request.createdAt);
  return Date.parse(thread.latestRun?.requestedAt ?? thread.createdAt);
}

/** Longest wait first, so a new ask lands below and never moves a card being read. */
export function sortSidebarNeeds<T extends AskedInput>(threads: readonly T[]): T[] {
  return [...threads].sort(
    (left, right) => askedAt(left) - askedAt(right) || left.id.localeCompare(right.id),
  );
}
