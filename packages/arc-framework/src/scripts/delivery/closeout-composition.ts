/** the Git, host and record bindings delivery closeout runs on, shared by its own verb and the merge that calls it */
import { stat } from "node:fs/promises";
import type { RepositoryGitCommonStatePublisher } from "../../lib/git-common-state.js";
import type { GitExec, RawGitExec } from "../../lib/git/exec.js";
import type { Store } from "../../lib/store/contract.js";
import type { DeliveryCloseoutDependencies } from "../../lib/delivery/closeout.js";
import {
  deleteDeliveryCandidateRef,
  deleteDeliveryLocalRef,
  deleteDeliveryRefreshCandidateRef,
  deleteDeliveryRemoteRef,
  observeDeliveryLocalRef,
  observeDeliveryRefreshCandidateRefs,
  observeDeliveryRemoteRef,
} from "../../lib/delivery/git-materialization.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../lib/delivery/plan.js";
import { createDeliveryRenameTransitionSource } from "../../lib/delivery/plan-resolution.js";
import { observeDeliveryGateCheckout, removeDeliveryGateCheckout } from "../../lib/delivery/residue-reaping.js";
import { readAncestry } from "../../lib/work-unit/git-decomposition-object-readers.js";
import { hostedGhRunner } from "../review-gate/hosted/gh-process.js";
import { GhDeliveryHostPort } from "./hosts/github.js";

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/** bind delivery closeout to one checkout's Git executor, store and common-directory publisher */
export async function composeDeliveryCloseoutDependencies(input: {
  readonly cwd: string;
  readonly exec: GitExec;
  readonly rawExec: RawGitExec;
  readonly store: Store;
  readonly publisher: RepositoryGitCommonStatePublisher;
  readonly baseBranch: string;
  readonly remote: string;
  readonly planStore?: DeliveryCloseoutDependencies["planStore"];
  readonly stateStore?: DeliveryCloseoutDependencies["stateStore"];
}): Promise<DeliveryCloseoutDependencies> {
  const { cwd, exec } = input;
  const host = new GhDeliveryHostPort(hostedGhRunner);
  return {
    planStore: input.planStore ?? new RepositoryDeliveryPlanStore(input.publisher, DeliveryPlanV1Codec),
    stateStore: input.stateStore ?? new RepositoryDeliveryStateStore(input.publisher),
    // the publisher's own answer, so a command that already read its common directory does not read it again
    gitCommonDir: await input.publisher.resolveCommonDir(),
    renameAuthority: input.baseBranch === ""
      ? { status: "unestablished" }
      : { status: "established", ref: `refs/heads/${input.baseBranch}` },
    renameTransitionSource: createDeliveryRenameTransitionSource(input.rawExec, input.store),
    residue: {
      observeRefreshCandidates: (planId) => observeDeliveryRefreshCandidateRefs(exec, planId),
      observeCandidate: (ref) => observeDeliveryLocalRef(exec, ref),
      observeGate: (path) => observeDeliveryGateCheckout({ exec, path, pathExists }),
      deleteCandidate: (request) => deleteDeliveryCandidateRef({ exec, ...request }),
      deleteRefreshCandidate: (request) => deleteDeliveryRefreshCandidateRef({ exec, ...request }),
      removeGate: (request) => removeDeliveryGateCheckout({ exec, pathExists, ...request }),
      deleteLocalMember: (request) => deleteDeliveryLocalRef({ exec, ...request }),
      deleteRemoteMember: (request) => deleteDeliveryRemoteRef({ exec, remote: input.remote, ...request }),
    },
    retirement: {
      observeLocalRef: (ref) => observeDeliveryLocalRef(exec, ref),
      observeRemoteRef: (ref) => observeDeliveryRemoteRef(exec, input.remote, ref),
      // pinned to the resolved checkout, because the ancestry answer must come from the repository this binding names
      readAncestry: (ancestor, descendant) => readAncestry(
        (command, args, options) => exec(command, args, { ...options, cwd }), ancestor, descendant),
      readTerminalRequest: (repository, binding) => host.readRequest(repository, binding),
    },
  };
}
