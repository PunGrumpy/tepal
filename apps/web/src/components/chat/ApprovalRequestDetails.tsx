import {
  fullAccessOverrideExplanation,
  PUSH_HOOKS_APPROVAL_QUESTION,
  type ThreadPendingApproval,
} from "@t3tools/client-runtime/state/thread-requests";
import { useMessages } from "gt-react";
import type { ReactNode } from "react";
import { ApprovalText } from "./ApprovalText";
import { PushHooksApprovalDetails } from "./PushHooksApprovalDetails";

/** Everything a person needs to read before they answer an approval. */
export function ApprovalRequestDetails({
  approval,
  notLiveNotice,
}: {
  approval: ThreadPendingApproval;
  notLiveNotice: ReactNode;
}) {
  const messages = useMessages();
  return (
    <>
      {approval.pushHooks ? (
        <>
          <p className="mb-1">{messages(PUSH_HOOKS_APPROVAL_QUESTION)}</p>
          <PushHooksApprovalDetails pushHooks={approval.pushHooks} />
        </>
      ) : (
        <ApprovalText text={approval.detail || approval.requestKind} />
      )}
      {approval.appName ? <p className="mt-2 text-muted-foreground">{approval.appName}</p> : null}
      {approval.responseCapability !== "live" ? (
        <p className="mt-2 text-warning">{notLiveNotice}</p>
      ) : null}
      {approval.reason ? <p className="mt-2 text-muted-foreground">{approval.reason}</p> : null}
      {approval.fullAccessOverride ? (
        <p className="mt-2 text-muted-foreground">
          {fullAccessOverrideExplanation(approval.fullAccessOverride, messages)}
        </p>
      ) : null}
    </>
  );
}
