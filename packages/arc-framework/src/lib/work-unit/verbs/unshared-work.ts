/** Shared pause report and handover admission over the checkout and published refs. */
import { boundedGitInvocation, type GitExec } from "../../git/exec.js";
import { DEFAULT_NETWORK_TIMEOUT_MS } from "../../git/remote-ref-reader.js";
import { GitProcessError } from "../../git/process-error.js";
import { readCheckoutChanges } from "../../git/worktree-removal.js";
import { scanRegisteredWorktrees } from "../../git/worktree-roster.js";
import { decodeWorktreeMarkerOwnership, readWorktreeMarker } from "../../git/worktree-marker.js";
import { selectWorkBranchLink, workBranchName } from "../../store/lifecycle-branch.js";
import type { StoreRecord } from "../../store/read.js";
import { ownerHolderRequest, type LocusPorts, type HoldingCheckoutResult } from "../locus-ports.js";
import { createLocusPorts } from "../../locus/lifecycle-ports.js";
import type { Store } from "../../store/contract.js";

/** checkout and Git boundaries used by pause and handover; `baseProtected` says the project takes no direct push to base */
export interface UnsharedWorkContext { cwd: string; exec: GitExec; baseBranch: string; baseProtected?: boolean; store?: Store; locusPorts?: LocusPorts; repository?: string }
/**
 * observed sharing evidence; a missing remote deliberately has no unshared count, and `unresolved` means origin was
 * fetched with no base to compare against. `branch` is the unit's linked branch or, when this clone has none, the branch
 * its checkout is on. it is null for a detached checkout, a protected base and no checkout.
 */
export interface UnsharedWorkReport {
  kind: "observed"; checkoutPath: string | null; changedPaths: string[]; branch: string | null;
  unsharedCommits: string[]; heldOnlyCommits: string[]; origin: "none" | "refreshed" | "unreachable" | "unresolved";
  warnings: string[];
}
/** A refusal to infer sharing from unavailable observations. */
export type UnsharedWorkResult = UnsharedWorkReport | { kind: "unobservable"; detail: string };
/** where a unit's commits end, and the branch that publishes them when there is one */
interface HeldWork { tip: string; branch: string | null }
type SharingEvidence = Pick<UnsharedWorkReport, "origin" | "unsharedCommits" | "heldOnlyCommits" | "warnings">;

/** name the commands that publish a report's unshared commits; commits on no branch, or on a protected base, need one first */
export function publishCommands(report: UnsharedWorkReport): string {
  return report.branch === null
    ? `git switch -c <name> in ${report.checkoutPath ?? "the holding checkout"}, then git push -u origin <name>`
    : `git push -u origin ${report.branch}`;
}

/** inspect uncommitted changes and commits the next owner cannot reach
 * @param ctx - Bound checkout, configured base, Git and locus ports.
 * @param record - Selected work-unit primary with its branch links.
 * @returns Sharing evidence, including offline and absent-remote distinctions.
 */
export async function readUnsharedWork(ctx: UnsharedWorkContext, record: StoreRecord): Promise<UnsharedWorkResult> {
  try {
    const checkoutPath = await findWorkUnitHoldingCheckout(ctx, record);
    const changes = checkoutPath === null ? { kind: "known" as const, paths: [] } : await readCheckoutChanges(ctx.exec, checkoutPath);
    if (changes.kind === "unobservable") return { kind: "unobservable", detail: changes.detail };
    const linked = linkedBranch(ctx, record);
    // a linked branch missing here may have been renamed with Git, so the checkout says where its commits are
    const held = linked !== null && (await existingRefs(ctx, [`refs/heads/${linked}`])).length > 0;
    const work = held ? { tip: `refs/heads/${linked}`, branch: linked } : await checkoutWork(ctx, checkoutPath);
    const remote = await ctx.exec("git", ["remote"], { cwd: ctx.cwd });
    const origin = remote.stdout.split(/\s+/u).includes("origin");
    const sharing = origin ? await publishedSharing(ctx, work) : await localSharing(ctx, work, linked !== null);
    return { kind: "observed", checkoutPath, changedPaths: changes.paths, branch: work?.branch ?? null, ...sharing };
  } catch (error) { return { kind: "unobservable", detail: error instanceof Error ? error.message : String(error) }; }
}

/** Find one owner-bound holder, refusing unbound operational claims with their recovery exits.
 * @param ctx - Checkout, store, bound Git, and optional locus lookup.
 * @param record - Selected owner whose marker supplies current occupancy.
 * @param checkoutPath - Exclude the checkout whose placement is being admitted.
 * @returns Its holding checkout, or absence; inconsistent observations throw.
 */
export async function findWorkUnitHoldingCheckout(ctx: Pick<UnsharedWorkContext, "cwd" | "exec" | "locusPorts" | "store">,
  record: Pick<StoreRecord, "reference" | "aliases">, checkoutPath?: string): Promise<string | null> {
  const result = await readWorkUnitCheckout(ctx, record, checkoutPath);
  if (result.kind === "unbound") throw new Error(result.reason);
  return result.kind === "held" ? result.path : null;
}

/** Observe a holder, optionally excluding the requesting checkout, while retaining unbound reporting evidence. */
export async function readWorkUnitCheckout(ctx: Pick<UnsharedWorkContext, "cwd" | "exec" | "locusPorts" | "store">,
  record: Pick<StoreRecord, "reference" | "aliases">, checkoutPath?: string): Promise<HoldingCheckoutResult> {
  const name = record.reference.owner.name;
  if (ctx.store?.capabilities.stateOffBranch) {
    const request = ownerHolderRequest(record);
    return (ctx.locusPorts ?? createLocusPorts({ ...ctx, store: ctx.store })).findHoldingCheckout({ ...request, ...(checkoutPath === undefined ? {} : { checkoutPath }) });
  }
  if (record.reference.owner.type === "work-item" && record.reference.owner.uid !== undefined) {
    throw new Error(`Bind the operational store to locate ${name}'s owner UUID, then retry.`);
  }
  const resolveLegacy = () => legacyHoldingCheckout(ctx, name);
  if (ctx.locusPorts !== undefined) return ctx.locusPorts.findHoldingCheckout({ kind: "creation", slug: name, resolveLegacy });
  const path = await resolveLegacy();
  return path === null ? { kind: "none" } : { kind: "held", path };
}

async function legacyHoldingCheckout(ctx: Pick<UnsharedWorkContext, "cwd" | "exec">, name: string): Promise<string | null> {
  const exec: GitExec = (command, args, options) => ctx.exec(command, args, { cwd: ctx.cwd, ...options });
  const roster = await scanRegisteredWorktrees(exec);
  if (!roster.ok) throw new Error(roster.message);
  const held: string[] = [];
  for (const registration of roster.worktrees) {
    const marker = await readWorktreeMarker(registration.path);
    if (marker.kind === "malformed") throw new Error(`${marker.path}: ${marker.message}`);
    if (marker.kind !== "present" || marker.marker.husk !== undefined) continue;
    const ownership = decodeWorktreeMarkerOwnership(marker.marker);
    if (ownership.kind === "current" && ownership.subject.kind === "work-unit" && ownership.subject.name === name) held.push(registration.path);
  }
  if (held.length > 1) throw new Error(`More than one checkout holds ${name}: ${held.join(", ")}`);
  return held[0] ?? null;
}

function linkedBranch(ctx: UnsharedWorkContext, record: StoreRecord): string | null {
  const selected = selectWorkBranchLink(record, { repository: ctx.repository });
  if (selected.kind === "ambiguous") throw new Error(selected.reason);
  return selected.kind === "none" ? null : workBranchName(selected.link.ref);
}

/** read a unit with no linked branch at its checkout's commit, whatever branch that is on, since activation would take it over */
async function checkoutWork(ctx: UnsharedWorkContext, checkoutPath: string | null): Promise<HeldWork | null> {
  if (checkoutPath === null) return null;
  const tip = await readHead(ctx, checkoutPath, ["--no-replace-objects", "rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
  if (tip === null) return null;
  const ref = await readHead(ctx, checkoutPath, ["symbolic-ref", "--quiet", "HEAD"]), branch = ref === null ? null : workBranchName(ref);
  return { tip, branch: ctx.baseProtected === true && branch === ctx.baseBranch ? null : branch };
}
/** read one fact about a checkout's HEAD, or null where Git exits 1 to say there is none */
async function readHead(ctx: UnsharedWorkContext, checkoutPath: string, args: string[]): Promise<string | null> {
  try { return (await ctx.exec("git", args, { cwd: checkoutPath, objectAccess: "local-only" })).stdout.trim(); }
  catch (error) { if (error instanceof GitProcessError && error.exitCode === 1) return null; throw error; }
}

async function localSharing(ctx: UnsharedWorkContext, work: HeldWork | null, linked: boolean): Promise<SharingEvidence> {
  const evidence = { origin: "none" as const, unsharedCommits: [], heldOnlyCommits: [], warnings: [] };
  if (work === null) return evidence;
  const bases = await existingRefs(ctx, [`refs/heads/${ctx.baseBranch}`, `refs/remotes/origin/${ctx.baseBranch}`]);
  return { ...evidence, heldOnlyCommits: bases.length === 0 ? [] : await walk(ctx, work.tip, bases),
    warnings: [...(linked ? ["No origin is configured; branch commits beyond base are held only in this clone."] : []),
      ...(bases.length === 0 ? ["No base ref resolves, so held-only commits cannot be listed."] : [])] };
}

async function publishedSharing(ctx: UnsharedWorkContext, work: HeldWork | null): Promise<SharingEvidence> {
  const branch = work?.branch ?? null, refreshed = await refreshSharingRefs(ctx, branch);
  const published = await existingRefs(ctx, [...(branch === null || refreshed.branchAbsent ? [] : [`refs/remotes/origin/${branch}`]),
    `refs/remotes/origin/${ctx.baseBranch}`]);
  if (work !== null && published.length === 0) return unlistedSharing(ctx, refreshed.reachable);
  return { origin: refreshed.reachable ? "refreshed" : "unreachable", unsharedCommits: work === null ? [] : await walk(ctx, work.tip, published), heldOnlyCommits: [],
    warnings: refreshed.reachable ? [] : ["origin was not refreshed; this report uses the refs the clone holds."] };
}
/** with nothing published to compare against, an empty list must not read as nothing unshared, nor the whole history as unshared */
function unlistedSharing(ctx: UnsharedWorkContext, fetched: boolean): SharingEvidence {
  const evidence = { unsharedCommits: [], heldOnlyCommits: [] };
  return fetched
    ? { ...evidence, origin: "unresolved", warnings: [`origin was fetched, but origin/${ctx.baseBranch} still does not resolve, as when origin is a shallow clone, so unshared commits cannot be listed.`] }
    : { ...evidence, origin: "unreachable", warnings: ["origin was not refreshed, and no published base resolves, so unshared commits cannot be listed."] };
}

async function refreshSharingRefs(ctx: UnsharedWorkContext, branch: string | null): Promise<{ reachable: boolean; branchAbsent: boolean }> {
  const base = await boundedGitInvocation(ctx.exec, ["fetch", "origin", `+refs/heads/${ctx.baseBranch}:refs/remotes/origin/${ctx.baseBranch}`], DEFAULT_NETWORK_TIMEOUT_MS, { cwd: ctx.cwd });
  if (branch === null || branch === ctx.baseBranch) return { reachable: base.outcome === "ok", branchAbsent: false };
  const work = await boundedGitInvocation(ctx.exec, ["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`], DEFAULT_NETWORK_TIMEOUT_MS, { cwd: ctx.cwd });
  if (work.outcome === "ok") return { reachable: base.outcome === "ok", branchAbsent: false };
  const presence = await boundedGitInvocation(ctx.exec, ["ls-remote", "--exit-code", "origin", `refs/heads/${branch}`], DEFAULT_NETWORK_TIMEOUT_MS, { cwd: ctx.cwd });
  const branchAbsent = presence.outcome === "error" && presence.error instanceof GitProcessError && presence.error.exitCode === 2;
  return { reachable: base.outcome === "ok" && branchAbsent, branchAbsent };
}
async function existingRefs(ctx: UnsharedWorkContext, refs: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const ref of refs) {
    try { await ctx.exec("git", ["--no-replace-objects", "rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd: ctx.cwd, objectAccess: "local-only" }); found.push(ref); }
    catch (error) { if (!(error instanceof GitProcessError && error.exitCode === 1)) throw error; }
  }
  return found;
}
async function walk(ctx: UnsharedWorkContext, tip: string, excluded: string[]): Promise<string[]> {
  if ((await existingRefs(ctx, [tip])).length === 0) return [];
  const result = await ctx.exec("git", ["--no-replace-objects", "rev-list", tip, "--not", ...excluded], { cwd: ctx.cwd, objectAccess: "local-only" });
  return result.stdout.trim().split(/\s+/u).filter(Boolean);
}
