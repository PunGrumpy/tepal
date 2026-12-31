import { useAtomValue } from "@effect/atom-react";
import { buildPendingUserInputAnswers } from "@t3tools/client-runtime/state/pending-user-input";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type {
  ThreadPendingApproval,
  ThreadPendingUserInput,
} from "@t3tools/client-runtime/state/thread-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT, Var } from "gt-react";
import { type MouseEvent, type ReactNode, type SyntheticEvent, useState } from "react";
import { environmentPresentations } from "../../state/presentation";
import { useEnvironmentScope } from "../../state/session";
import {
  childThreadApprovalsAtom,
  environmentThreadDetails,
  threadEnvironment,
} from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { ApprovalRequestDetails } from "../chat/ApprovalRequestDetails";
import { ComposerPendingApprovalActions } from "../chat/ComposerPendingApprovalActions";
import { useApprovalResponder } from "../chat/useApprovalResponder";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { inlineQuestion } from "./SidebarThreadAsk.logic";

// Answering closes the gap, so the next card can slide under a pointer that is mid double-click.
const ANSWER_GUARD_MS = 500;
let answeredAt = Number.NEGATIVE_INFINITY;

function markAnswered() {
  answeredAt = performance.now();
}

function dropRepeatedAnswer(event: MouseEvent) {
  if (event.timeStamp - answeredAt >= ANSWER_GUARD_MS) return;
  event.preventDefault();
  event.stopPropagation();
}

function stopPropagation(event: SyntheticEvent) {
  event.stopPropagation();
}

function AskFrame({
  label,
  error = null,
  children,
}: {
  label: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      data-testid="sidebar-thread-ask"
      data-thread-ask
      className="px-(--sidebar-row-content-inset) pb-2 text-xs"
      onClickCapture={dropRepeatedAnswer}
      // The list item starts row drags, and reading a command means selecting its text.
      onPointerDown={stopPropagation}
    >
      {children}
      {error !== null ? (
        <p role="alert" className="mt-2 text-error-foreground">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function ApprovalAsk({
  thread,
  title,
  childTitle,
  approval,
}: {
  thread: ScopedThreadRef;
  title: string;
  childTitle?: string;
  approval: ThreadPendingApproval;
}) {
  const gt = useGT();
  const { canOperate, responding, error, respondToApproval } = useApprovalResponder(thread);
  return (
    <AskFrame label={gt`Approval for ${{ title }}`} error={error}>
      {childTitle ? (
        <p className="mb-1 truncate text-muted-foreground">
          <T>
            From <Var>{childTitle}</Var>
          </T>
        </p>
      ) : null}
      <div className="rounded-lg bg-ask-surface px-2 py-1.5">
        <ApprovalRequestDetails
          approval={approval}
          notLiveNotice={<T>The agent stopped. Open the thread to restart it.</T>}
        />
      </div>
      <div className="mt-2 flex flex-wrap justify-end gap-1.5">
        <ComposerPendingApprovalActions
          environmentId={thread.environmentId}
          requestId={approval.requestId}
          isResponding={responding}
          canRespond={approval.responseCapability === "live"}
          disabled={!canOperate}
          options={approval.options}
          onRespondToApproval={(requestId, decision) => {
            markAnswered();
            return respondToApproval(requestId, decision);
          }}
        />
      </div>
    </AskFrame>
  );
}

function QuestionAsk({
  thread,
  title,
  request,
  onOpen,
}: {
  thread: ScopedThreadRef;
  title: string;
  request: ThreadPendingUserInput;
  onOpen: () => void;
}) {
  const gt = useGT();
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const question = inlineQuestion(request);
  const answer = async (value: string) => {
    const answers = buildPendingUserInputAnswers(request.questions, {
      [request.questions[0]!.id]: { selectedOptionValues: [value] },
    });
    if (!canOperate || responding || answers === null) return;
    markAnswered();
    setResponding(true);
    setError(null);
    const result = await respond({
      environmentId: thread.environmentId,
      input: { threadId: thread.threadId, requestId: request.requestId, answers },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(failure instanceof Error ? failure.message : gt`Failed to submit user input.`);
    }
    setResponding(false);
  };
  return (
    <AskFrame label={gt`Question from ${{ title }}`} error={error}>
      <p className="line-clamp-4 text-sm wrap-anywhere text-foreground select-text">
        {request.questions[0]?.question}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {question === null ? (
          <Button size="xs-multiline" variant="outline" onClick={onOpen}>
            <T>Open to answer</T>
          </Button>
        ) : (
          question.options.map((option) => (
            <SharedTooltipTrigger
              key={option.value ?? option.label}
              label={option.description}
              render={
                <Button
                  size="xs-multiline"
                  variant="outline"
                  className="max-w-full text-start"
                  disabled={!canOperate || responding}
                  onClick={() => void answer(option.value ?? option.label)}
                >
                  {option.label}
                </Button>
              }
            />
          ))
        )}
      </div>
    </AskFrame>
  );
}

// Four lines of question over one row of answers, which most questions fill.
export function SidebarThreadAskSpace() {
  return (
    <div
      aria-hidden
      data-thread-ask
      className="h-30 space-y-2.5 px-(--sidebar-row-content-inset) pt-1.5"
    >
      <div className="h-2.5 rounded-full bg-foreground/6" />
      <div className="h-2.5 rounded-full bg-foreground/6" />
      <div className="h-2.5 w-3/5 rounded-full bg-foreground/6" />
    </div>
  );
}

/** Whether the question is still on its way, not lost with its machine. */
function useAskIsLoading(thread: ScopedThreadRef): boolean {
  const phase = useAtomValue(environmentPresentations.connectionPhaseAtom(thread.environmentId));
  const status = useAtomValue(environmentThreadDetails.statusAtom(thread));
  const error = useAtomValue(environmentThreadDetails.errorAtom(thread));
  return (phase === "connected" || phase === "connecting") && status !== "deleted" && !error;
}

function OwnAsk({
  thread,
  title,
  onOpen,
}: {
  thread: ScopedThreadRef;
  title: string;
  onOpen: () => void;
}) {
  const pending = useAtomValue(environmentThreadDetails.pendingRequestsAtom(thread));
  const loading = useAskIsLoading(thread);
  if (pending === null) return loading ? <SidebarThreadAskSpace /> : null;
  const approval = pending.approvals[0];
  if (approval) {
    return (
      <ApprovalAsk key={approval.requestId} thread={thread} title={title} approval={approval} />
    );
  }
  const request = pending.userInputs[0];
  return request ? (
    <QuestionAsk
      key={request.requestId}
      thread={thread}
      title={title}
      request={request}
      onOpen={onOpen}
    />
  ) : null;
}

function SubagentAsk({ thread, title }: { thread: ScopedThreadRef; title: string }) {
  const entry = useAtomValue(childThreadApprovalsAtom(thread))[0];
  return entry ? (
    <ApprovalAsk
      key={entry.approval.requestId}
      thread={entry.thread}
      title={title}
      childTitle={entry.title}
      approval={entry.approval}
    />
  ) : null;
}

/**
 * What a waiting thread asks for, answered without opening it. Reads the thread's detail, so mount
 * it only for rows near the viewport.
 */
export function SidebarThreadAsk({
  threadRef,
  title,
  asksItself,
  onOpen,
}: {
  threadRef: ScopedThreadRef;
  title: string;
  /** False when only a subagent under the thread asks. */
  asksItself: boolean;
  onOpen: () => void;
}) {
  return asksItself ? (
    <OwnAsk thread={threadRef} title={title} onOpen={onOpen} />
  ) : (
    <SubagentAsk thread={threadRef} title={title} />
  );
}
