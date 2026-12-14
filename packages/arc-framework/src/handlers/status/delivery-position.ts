/** Read delivery position with the command's Git executor and local delivery stores. */
import type { SessionInitProbes } from "../../commands/status.js";
import type { ResolvedSettingsResult } from "../../lib/config/resolved-settings.js";
import { createRawGitExec } from "../../lib/io-context.js";
import type { GitExec } from "../../lib/git/exec.js";
import { sessionRemotePrerequisites } from "../status-remote-context.js";
import { createSessionDeliveryObservationHost } from "./session-evidence.js";
import { projectDeliveryContributionEndpoints } from "../../lib/delivery/contribution-proof.js";
import { proveGitDeliveryContribution } from "../../lib/delivery/git-contribution-proof.js";
import { observeDeliveryEligibilityRef } from "../../lib/delivery/git-eligibility.js";
import { observeGitDeliveryLandingResult } from "../../lib/delivery/git-landing-result.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../lib/delivery/plan.js";
import { resolveChangeRequestLifecycleConfiguration } from "../../lib/errand/change-request-lifecycle.js";
import { RepositoryGitCommonStatePublisher } from "../../lib/git-common-state.js";
import { observeRepositoryDeliveryPosition } from "../../lib/session-init/delivery-position-facts.js";
import { readDeliveryPositionView } from "../../lib/session-init/delivery-position.js";
import { hostedGhRunner } from "../../scripts/review-gate/hosted/gh-process.js";

/** Keep fetch and maintenance in the session's Git scope when a store reader is open. */
export function createSessionDeliveryPositionProbe(cwd: string, exec: GitExec,
  readSettings: () => Promise<ResolvedSettingsResult>): NonNullable<SessionInitProbes["deliveryPosition"]> {
  const deliveryPublisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  const deliveryPlans = new RepositoryDeliveryPlanStore(deliveryPublisher, DeliveryPlanV1Codec);
  const deliveryStates = new RepositoryDeliveryStateStore(deliveryPublisher);
  return async (context, { workUnitId }) => {
    const result = await readDeliveryPositionView(workUnitId, {
      plans: {
        enumerateCurrentReadOnly: () => deliveryPlans.enumerateCurrentReadOnly(),
      },
      states: deliveryStates,
      observe: async (plan, state, revision) => {
        const prerequisites = sessionRemotePrerequisites(context);
        const objectAvailability = prerequisites.kind === "supplied"
          ? prerequisites.objectAvailability
          : null;
        if (prerequisites.kind === "not-needed"
          || prerequisites.snapshot.kind !== "available"
          || objectAvailability?.kind !== "complete") {
          return { status: "refused" };
        }
        const resolved = await readSettings();
        const configuration = await resolveChangeRequestLifecycleConfiguration(
          exec,
          `refs/heads/${resolved.settings["branch.base"]}`,
        );
        const deliveryHost = createSessionDeliveryObservationHost(hostedGhRunner);
        return configuration === null
          ? { status: "refused" }
          : observeRepositoryDeliveryPosition(plan, state, revision, {
            exec,
            cwd,
            host: deliveryHost,
            repository: configuration.repositoryRef,
            remoteHeads: prerequisites.snapshot.tips,
            localCommits: objectAvailability.commits,
            materializeTarget: async (coordinates) => {
              if (objectAvailability.commits[coordinates.head] !== true) return false;
              const localOnlyExec: GitExec = (command, args, options) => exec(command, args, {
                ...options,
                cwd,
                objectAccess: "local-only",
              });
              const local = await observeDeliveryEligibilityRef(localOnlyExec, coordinates.head);
              return local?.head === coordinates.head && local.tree === coordinates.tree;
            },
            observeLandedResult: ({ mergeCommitSha, strategy, beforeMember }) => (
              observeGitDeliveryLandingResult({
                exec, cwd, remote: "origin", resultHead: mergeCommitSha, strategy, beforeMember,
              })
            ),
            proveContribution: (endpoints) => proveGitDeliveryContribution({
              exec: createRawGitExec(cwd),
              ...projectDeliveryContributionEndpoints(endpoints),
            }),
          }, { terminalAuthoringMovement: "allow-append-only" });
      },
    });
    if (result.status === "refused") {
      throw new Error(`Delivery position is unavailable: ${result.reason}.`);
    }
    return result.value;
  };
}
