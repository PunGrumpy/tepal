import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import { useGT } from "gt-react";
import { useState } from "react";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";

/** Answers one thread's approvals from outside its composer. */
export function useApprovalResponder(thread: ScopedThreadRef) {
  const gt = useGT();
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToApproval, { reportFailure: false });
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    canOperate,
    responding,
    error,
    respondToApproval: async (requestId: RuntimeRequestId, decision: ProviderApprovalDecision) => {
      if (!canOperate || responding) return;
      setResponding(true);
      setError(null);
      const result = await respond({
        environmentId: thread.environmentId,
        input: { threadId: thread.threadId, requestId, decision },
      });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const failure = squashAtomCommandFailure(result);
        setError(
          failure instanceof Error ? failure.message : gt`Failed to submit approval decision.`,
        );
      }
      setResponding(false);
      return result;
    },
  };
}
