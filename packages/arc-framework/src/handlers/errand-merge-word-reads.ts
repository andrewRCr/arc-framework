/** the reads an offer to approve an Errand's merge ahead rests on, bound to one checkout, its store and the host */
import { readBackingRepository, readConfigSettings } from "../lib/config/status-reader.js";
import { getCurrentBranch, type GitExec } from "../lib/git/exec.js";
import { localLifecycleTip } from "../lib/git/lifecycle-ref-refresh.js";
import { createRawGitExec } from "../lib/io-context.js";
import { readGivenAheadSettings } from "../lib/merge-given-ahead/settings.js";
import { readWorkingChange } from "../lib/merge-given-ahead/working-change.js";
import type { WordOfferReads } from "../lib/merge-word/offer.js";
import { readStoreGitDirectories } from "../lib/store/checkout-location.js";
import { readStoreRemoteRoles } from "../lib/store/create.js";
import { createDefaultRefStorePorts } from "../lib/store/default-ports.js";
import { recordReferences, type Store } from "../lib/store/index.js";
import { getOrCreateMachineId } from "../lib/store/machine-id.js";
import { observeRecords } from "../lib/store/record-observations.js";
import { StoreRefusalError } from "../lib/store/refusal-error.js";
import { hostedGhRunner, type HostedProcessRunner } from "../scripts/review-gate/hosted/gh-process.js";
import { createGhChangeRequestResolutionPort } from "../scripts/review-gate/hosts/github/change-request.js";
import { readGhRequiredStatusPolicy } from "../scripts/review-gate/hosts/github/checks-await.js";
import { createGhMergeMethodPolicyPort } from "../scripts/review-gate/hosts/github/merge-method.js";
import { readReviewCheckoutErrandSelection } from "../scripts/review-gate/hosts/local/review-errand.js";
import { MergeMethodSchema, resolveMergeMethod } from "../scripts/review-gate/merge-method.js";
import { parseReviewSourceIds } from "../scripts/review-gate/policy/lane-policy-config.js";
import type { ReviewCheckoutReads } from "../scripts/review-gate/runtime/command-reads.js";

/** the checkout, store and identity a command works with, composed as the Errand merge composes its own */
export interface ErrandMergeWordReadsInput {
  readonly cwd: string;
  readonly exec: GitExec;
  readonly identity: string;
  readonly store: Store;
  readonly reads?: Pick<ReviewCheckoutReads, "rawExec">;
  readonly hostedRunner?: HostedProcessRunner;
}

/** bind the seven reads. none is made until it is asked for, and only the last reaches the network. */
export function createErrandMergeWordReads(input: ErrandMergeWordReadsInput): WordOfferReads {
  const { cwd, store, identity } = input, runner = input.hostedRunner ?? hostedGhRunner;
  const exec: GitExec = (command, args, options) => input.exec(command, args, { cwd, ...options });
  const ports = createDefaultRefStorePorts({ checkoutRoot: cwd, exec, backingRepository: () => readBackingRepository(cwd) });
  const readSettings = async () => (await readConfigSettings(cwd)).settings;
  return {
    checkout: async () => {
      const { "branch.protection": protection } = await readSettings(), { stateOffBranch } = store.capabilities;
      // a project with no merge to approve ahead is answered by that, and not by a claim that can't be read
      const held = stateOffBranch && protection === "full" ? await readReviewCheckoutErrandSelection({ cwd, store }) : null;
      return { stateOffBranch, protection, branch: await getCurrentBranch(exec),
        errand: held === null ? null : { slug: held.record.slug, claimId: held.record.claimId, branch: held.record.branch, workItem: held.workItem } };
    },
    baseCopy: async () => {
      const branch = (await readSettings())["branch.base"], ref = `refs/remotes/origin/${branch}`, commit = await localLifecycleTip(exec, cwd, ref);
      if (commit === null) throw new Error(`This clone holds no ${ref}. Run git fetch origin ${branch}, then retry.`);
      return { branch, commit, settings: await readGivenAheadSettings(cwd, commit) };
    },
    remotes: () => readStoreRemoteRoles(ports),
    log: async ({ workItem }) => {
      const { commonDir } = await readStoreGitDirectories(ports);
      const clone = await getOrCreateMachineId({ commonGitDir: commonDir, identity, fs: ports.fs,
        exclusiveCreate: (path, content) => ports.fs.exclusiveCreate(path, content) });
      const reference = recordReferences["work-item/autonomy-log"](workItem), read = await store.read({ reference });
      if (read.status === "refused" && read.refusal.code !== "not-found") throw new StoreRefusalError(read.refusal, true);
      const record = read.status === "ok" ? read.result : null;
      const [observed = { reference, expected: null }] = observeRecords(record === null ? [] : [record]);
      return { clone, content: record?.content ?? null, observed };
    },
    reviewSources: async () => parseReviewSourceIds((await readSettings())["review.standard_sources"]),
    change: ({ commit }) => readWorkingChange({ exec: input.reads?.rawExec() ?? createRawGitExec(cwd), checkoutRoot: cwd, baseSha: commit }),
    host: async (baseBranch) => {
      // the merge names the repository the same way, so both read one policy fingerprint
      const repository = await createGhChangeRequestResolutionPort(exec, cwd).resolveRepository();
      const configured = MergeMethodSchema.safeParse((await readSettings())["merge.strategy"]);
      const [{ contexts }, method] = await Promise.all([
        readGhRequiredStatusPolicy(runner, repository, baseBranch, new AbortController().signal),
        configured.success ? resolveMergeMethod(configured.data, createGhMergeMethodPolicyPort(runner), repository, "non-delivery", baseBranch)
          : { state: "blocked" as const, reason: "invalid-input" as const, remedy: { text: "Set merge.strategy to merge, rebase or squash." } },
      ]);
      return { requiredChecks: contexts, method };
    },
  };
}
