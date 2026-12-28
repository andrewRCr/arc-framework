/** Exact detached husk admission against the selected operational retirement version. */
import { isAbsolute, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readWorktreeMarker, decodeWorktreeHuskStamp, type WorktreeMarker } from "../git/worktree-marker.js";
import { decideHuskCleanup, isWorktreeClean } from "../git/worktree-cleanup.js";
import { isContainedIn, isLandedInBase } from "../git/branch-containment.js";
import { scanRegisteredWorktrees, type RegisteredWorktree } from "../git/worktree-roster.js";
import type { StoreRetirementEvidence } from "./store-retirement-evidence.js";
import { teardownSubjectOperand } from "./store-retirement-evidence.js";
import type { TeardownContext } from "./verbs/teardown.js";
import type { GitExec } from "../git/exec.js";
import type { Store } from "../store/contract.js";
import { recordReferences, OwnerIdentitySchema } from "../store/identity.js";
import { NonTerminalRetirementError, readStoreRetirementEvidence } from "./store-retirement-evidence.js";
/** Captured exact selection rechecked while the existing physical lock is held. */
export interface SelectedStoreRetirementHusk { path: string; revalidate: () => Promise<void> }
interface HuskInput { ctx: Pick<TeardownContext, "exec" | "readMarker" | "scanWorktrees">; evidence: StoreRetirementEvidence; baseOid: string; path: string }
type EvidenceInput = Pick<HuskInput, "ctx" | "evidence" | "baseOid">;

/** Validate native terminal identity and current Store evidence without reading Git lifecycle artifacts. */
export async function validateStoreHuskEvidence(input: { store: Store; exec: GitExec; marker: WorktreeMarker; baseOid: string }): Promise<boolean> {
  const stamp = input.marker.husk;
  if (stamp?.subject.kind !== "work-unit" || stamp.subject.uid === undefined
    || decodeWorktreeHuskStamp(stamp, { stateOffBranch: true }).kind !== "current") return false;
  let evidence: StoreRetirementEvidence;
  try {
    evidence = await readStoreRetirementEvidence(input.store,
      recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: stamp.subject.name, uid: stamp.subject.uid })));
  } catch (error) {
    if (error instanceof NonTerminalRetirementError) return false;
    throw error;
  }
  if (!nativeHuskOwnerMatches(input.marker, evidence)) return false;
  // session start only looks, so a commit missing here must not start a fetch
  const exec: GitExec = (command, args, options) => input.exec(command, args, { ...options, objectAccess: "local-only" });
  const context: EvidenceInput = { ctx: { exec }, evidence, baseOid: input.baseOid };
  return await huskEvidenceMatches(context, stamp.evidence)
    && (evidence.rule !== "landed" || await stampedHeadPreserved(context, stamp.sha, stamp.branch));
}

/** Match the marker and terminal stamp to the exact native retirement owner. */
export function nativeHuskOwnerMatches(marker: WorktreeMarker, evidence: StoreRetirementEvidence): boolean {
  const stamp = marker.husk, owner = evidence.record.reference.owner;
  return marker.spawnedByArc && owner.type === "work-item" && owner.uid !== undefined
    && marker.createdFor?.kind === "work-unit" && marker.createdFor.uid === owner.uid
    && stamp?.subject.kind === "work-unit" && stamp.subject.name === evidence.name && stamp.subject.uid === owner.uid;
}
/** Select one exact linked husk, retaining its marker and HEAD predicates through final locked removal. */
export async function selectStoreRetirementHusk(input: HuskInput, worktrees: readonly RegisteredWorktree[]): Promise<SelectedStoreRetirementHusk> {
  if (!isAbsolute(input.path)) throw Error("--husk requires an absolute registered checkout path; inspect git worktree list and retry.");
  const selected = await readHusk(input, worktrees);
  return { path: selected.path, revalidate: async () => {
    const scan = await (input.ctx.scanWorktrees ?? scanRegisteredWorktrees)(input.ctx.exec);
    if (!scan.ok) throw Error(scan.message);
    const fresh = await readHusk(input, scan.worktrees);
    if (fresh.head !== selected.head || !isDeepStrictEqual(fresh.marker, selected.marker)) throw Error("The selected husk generation changed; inspect its marker and HEAD, then retry teardown.");
  } };
}
async function readHusk(input: HuskInput, worktrees: readonly RegisteredWorktree[]) {
  const matches = worktrees.filter((entry) => resolve(entry.path) === resolve(input.path));
  const checkout = matches[0];
  if (matches.length !== 1 || checkout === undefined || checkout.primary || !checkout.detached) throw Error(`No exact registered detached linked husk matches ${input.path}; inspect git worktree list and retry with its absolute path.`);
  const marker = await (input.ctx.readMarker ?? readWorktreeMarker)(checkout.path);
  if (marker.kind !== "present" || marker.marker.husk === undefined
    || !nativeHuskOwnerMatches(marker.marker, input.evidence)) {
    throw Error("The selected husk does not carry the current design unit's exact owner UID in both its marker and "
      + "terminal stamp; repair the exact subject/marker evidence, then retry.");
  }
  const decoded = decodeWorktreeHuskStamp(marker.marker.husk, { stateOffBranch: true });
  if (decoded.kind !== "current" || !await huskEvidenceMatches(input, decoded.evidence)) throw Error("The selected husk's retirement evidence does not match the exact selected store version; repair its trusted lineage reference/version/digest, then retry.");
  const clean = await isWorktreeClean({ exec: input.ctx.exec, cwd: checkout.path });
  const decision = decideHuskCleanup({ marker, clean, head: checkout.head });
  if (decision.action !== "removable") throw Error(`Selected husk cleanup is blocked (${decision.reason}); preserve or discard changes, restore its stamped HEAD if appropriate, then retry.`);
  const stamp = marker.marker.husk;
  if (input.evidence.rule === "landed" && !await stampedHeadPreserved(input, stamp.sha, stamp.branch)) {
    throw Error(`The selected husk's stamped commit ${stamp.sha} is not proven landed in base or held by a local branch. Land it, or put that exact commit on a local branch named ${stamp.branch}, then retry arc teardown ${teardownSubjectOperand({ kind: "owner", owner: input.evidence.record.reference.owner })} --husk ${input.path}.`);
  }
  return { path: checkout.path, head: checkout.head, marker: marker.marker };
}
/** whether base or the husk's own local branch holds its commit; a copy on origin can be gone after the next prune */
async function stampedHeadPreserved(input: EvidenceInput, sha: string, branch: string): Promise<boolean> {
  return await isLandedInBase(input.ctx.exec, sha, input.baseOid, input.evidence.record.links?.landingCommit?.sha)
    || await isContainedIn(input.ctx.exec, sha, `refs/heads/${branch}`);
}
async function huskEvidenceMatches(input: EvidenceInput, stamp: NonNullable<WorktreeMarker["husk"]>["evidence"]): Promise<boolean> {
  const selected = input.evidence.evidence;
  if (stamp.kind === "lineage") return isDeepStrictEqual(stamp, selected);
  if (stamp.kind !== "shipped" || selected.kind !== "shipped") return false;
  return stamp.expectedLifecycle === "completed" && stamp.resultDigest === selected.resultDigest
    && typeof stamp.baseProofOid === "string" && await isContainedIn(input.ctx.exec, stamp.baseProofOid, input.baseOid);
}
