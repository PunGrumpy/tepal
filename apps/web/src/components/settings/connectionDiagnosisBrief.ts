import type { ConnectionDiagnosis } from "@t3tools/client-runtime/connection";
import { msg } from "gt-react";

import type { MessageResolver } from "~/i18n/messages";

/** Failures whose headline names the host. The rest are about this device or T3 Connect. */
export function connectionDiagnosisBrief(
  { failure, headline }: Pick<ConnectionDiagnosis, "failure" | "headline">,
  resolve: MessageResolver,
): string {
  switch (failure.cause) {
    case "outdated":
      return resolve(msg("It runs an older T3 Code"));
    case "session_expired":
      return resolve(msg("This device's session expired"));
    case "session_revoked":
      return resolve(msg("This device's access was revoked"));
    case "missing_credential":
      return resolve(msg("T3 Code did not receive this device's sign-in"));
    case "dpop_proof_rejected":
      return failure.hop === "relay"
        ? headline
        : resolve(msg("T3 Code did not accept this device"));
    case "not_linked":
      return resolve(msg("Not linked to your T3 Connect account"));
    case "server_error":
      return resolve(msg("T3 Code returned an error"));
    case "invalid_response":
      return resolve(msg("T3 Code sent an unexpected answer"));
    case "origin_unreachable":
      return resolve(msg("The tunnel works, but T3 Code did not answer"));
    case "tunnel_pending":
      return resolve(msg("The tunnel is still being set up"));
    case "tunnel_not_enabled":
      return resolve(msg("T3 Connect is not turned on there"));
    case "released":
    case "tunnel_down":
      return resolve(msg("The tunnel is offline"));
    case "dns":
      return resolve(msg("The tunnel address did not resolve"));
    case "tls":
      return resolve(msg("The secure connection to the tunnel failed"));
    case "refused":
      return resolve(msg("The tunnel refused the connection"));
    case "timeout":
      return resolve(msg("No answer in time"));
    case "offline":
    case "session_pending":
    case "sign_in_missing":
    case "approval_pending":
    case "clock_skew":
    case "relay_error":
      return headline;
    case "unknown":
    case null:
      break;
  }
  switch (failure.hop) {
    case "device":
    case "relay":
      return headline;
    case "tunnel":
      return resolve(msg("Could not reach the tunnel"));
    case "server":
      if (failure.reason === "permission") {
        return resolve(msg("This device does not have permission"));
      }
      return failure.reason === "authentication"
        ? resolve(msg("T3 Code did not accept this device"))
        : resolve(msg("T3 Code did not answer"));
  }
}
