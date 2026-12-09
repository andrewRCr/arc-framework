/** Release machine-local work-unit occupancy without changing its operational lifecycle. */
import { teardownOperand } from "../work-unit/store-retirement-evidence.js";
import { ownerHolderRequest } from "../work-unit/locus-ports.js";
import { describeRecordConflicts } from "../store/conflict-diagnostics.js";
import { dirname, resolve } from "node:path";
import { MetaPauseSchema, ParsedMetaRecordSchema } from "../active/meta-schema.js";
import { localPathContains } from "../local-path-identity.js";
import { SlugSchema, WorkUnitStateSchema } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import type { StoreRecord } from "../store/read.js";
import type { StoreResult } from "../store/refusal.js";
import type { GitExec } from "../git/exec.js";
import { GitProcessError } from "../git/process-error.js";
import { scanRegisteredWorktrees, type RegisteredWorktree } from "../git/worktree-roster.js";
import { decodeWorktreeMarkerOwnership, readWorktreeMarkerGeneration, removeWorktreeMarkerGeneration } from "../git/worktree-marker.js";
import { releaseWorktreeCheckout, removeWorktreeCheckout, describeRemovalRefusal, type ProjectionRemovalSlots } from "../git/worktree-removal.js";
import type { LocusPorts } from "../work-unit/locus-ports.js";
import { createLocusPorts } from "./lifecycle-ports.js";
import { inspectCheckoutMarker, type PresentMarker } from "./marker-occupancy.js";
import { ownedInFlight } from "./unbound-marker.js";
import { withWorktreeOperationLock } from "../work-unit/worktree-operation-lock.js";
export interface LocusReleaseContext {
  cwd: string; exec: GitExec; store: Store; identity: string; baseBranch: string;
  locusPorts?: LocusPorts; projectionRemovalSlots?: ProjectionRemovalSlots; chdir?: (path: string) => void;
}
export type LocusReleaseResult = { status: "released"; checkoutPath: string; spawned: boolean; nextCheckoutPath?: string }
  | { status: "refused"; reason: string };
/** Release the named holding checkout, or the entering checkout when unnamed. */
export async function runLocusRelease(ctx: LocusReleaseContext, slug?: string): Promise<LocusReleaseResult> {
  if (!ctx.store.capabilities.stateOffBranch) return { status: "refused", reason: "Locus release is unsupported until state lives off the branch; use arc park and arc teardown." };
  const exec: GitExec = (command, args, options) => ctx.exec(command, args, { cwd: ctx.cwd, ...options });
  try {
    return await withWorktreeOperationLock({ exec, cwd: ctx.cwd, operation: () => releaseUnderLock({ ...ctx, exec }, slug) });
  } catch (error) { return refused(error instanceof Error ? error.message : String(error)); }
}
async function releaseUnderLock(ctx: LocusReleaseContext, slug?: string): Promise<LocusReleaseResult> {
  const exec = ctx.exec;
  const ports = ctx.locusPorts ?? createLocusPorts({ cwd: ctx.cwd, exec, store: ctx.store });
  const target = slug === undefined ? ctx.cwd : await namedReleaseCheckout(ctx.store, ports, slug, ctx.identity);
  if (target === null) return refused(`No checkout here holds '${slug}'. Run arc locus --json to inspect this machine's checkouts.`);
  const occupancy = await inspectCheckoutMarker({ cwd: target, store: ctx.store, identity: ctx.identity });
  if (occupancy.kind === "clear") return refused(`Checkout ${target} has no design-unit marker to release.`
    + " Run arc locus --json to inspect this machine's checkouts.");
  if (occupancy.kind === "unreadable") return refused(occupancy.reason);
  const authority = await releaseAuthority(ctx.store, ctx.identity, occupancy);
  if (authority !== null) return refused(authority);
  const topology = await scanRegisteredWorktrees(exec);
  if (!topology.ok) return refused(`${topology.message}. Run again once Git lists the worktrees.`);
  const checkout = topology.worktrees.find(entry => resolve(entry.path) === resolve(target));
  const primary = topology.worktrees.find(entry => entry.primary);
  if (checkout === undefined || primary === undefined) return refused("The target or primary checkout is absent from the registered-worktree listing. Run again once Git lists the worktrees.");
  const spawned = occupancy.marker.marker.spawnedByArc;
  if (spawned && checkout.primary) return refused("A spawned marker cannot authorize removal of the primary checkout. Inspect and repair its marker first.");
  if (spawned) await requirePreservedDetachedHead(exec, checkout, ctx.baseBranch);
  await revalidateMarker(target, occupancy.marker);
  const nextCheckoutPath = await leaveReleasedCheckout(ctx, target, primary.path);
  await releaseCheckout({ ...ctx, exec }, target, primary.path, spawned, occupancy.marker);
  return { status: "released", checkoutPath: target, spawned, ...(nextCheckoutPath === undefined ? {} : { nextCheckoutPath }) };
}
async function namedReleaseCheckout(store: Store, ports: LocusPorts, slug: string, identity: string): Promise<string | null> {
  const primary = await namedReleasePrimary(store, slug);
  if (primary?.status === "refused" && primary.refusal.code !== "not-found") throw new Error(
    `${primary.refusal.condition} ${primary.refusal.remedy.text} To release an unbound checkout, run arc locus release from inside that checkout.`);
  if (primary?.status === "ok" && primary.result.placement?.kind !== "completed") {
    const holder = await ports.findHoldingCheckout(ownerHolderRequest(primary.result));
    if (holder.kind === "unbound") {
      if (ownedInFlight(primary.result, identity)) throw new Error(holder.reason);
      return holder.path;
    }
    if (holder.kind === "held") return holder.path;
  }
  const unbound = await ports.findHoldingCheckout({ kind: "creation", slug });
  return unbound.kind === "held" ? unbound.path : null;
}

async function namedReleasePrimary(store: Store, slug: string): Promise<StoreResult<StoreRecord> | null> {
  const lookup = await store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) });
  if (lookup.status === "refused") return lookup;
  if (lookup.result.reference.kind !== "work-item/meta") return null;
  return store.read({ reference: lookup.result.reference });
}

async function releaseAuthority(store: Store, identity: string, occupancy: Extract<Awaited<ReturnType<typeof inspectCheckoutMarker>>, { kind: "occupied" | "unbound" }>): Promise<string | null> {
  const ownership = decodeWorktreeMarkerOwnership(occupancy.marker.marker);
  if (ownership.kind !== "current" || ownership.subject.kind !== "work-unit" || occupancy.marker.marker.husk !== undefined) return occupancy.reason;
  if (occupancy.kind === "unbound") return null;
  if (occupancy.missingRecord) return null;
  if (occupancy.workUnit === null) return occupancy.reason;
  if (occupancy.workUnit.conflicts.length > 0) return "The design-unit record has unresolved conflicts."
    + describeRecordConflicts(occupancy.workUnit.conflicts);
  const fields = ParsedMetaRecordSchema.parse(occupancy.workUnit.fields);
  WorkUnitStateSchema.parse(fields.state);
  if (fields.owner === null)
    return "The design-unit owner is unavailable. Repair the owner before releasing its checkout.";
  if (fields.owner !== identity || occupancy.workUnit.placement?.kind === "backlog") return null;
  if (occupancy.workUnit.placement?.kind === "completed" || fields.state === "Shipped")
    return "The design unit has ended; run arc teardown "
      + `${await teardownOperand(store, occupancy.workUnit.reference.owner)}.`;
  if (fields.pause !== null) { MetaPauseSchema.parse(fields.pause); return null; }
  return occupancy.reason;
}
async function revalidateMarker(checkout: string, expected: PresentMarker): Promise<void> {
  const current = await readWorktreeMarkerGeneration(checkout);
  if (current.kind !== "present" || !current.bytes.equals(expected.bytes)) throw new Error(`Checkout ${checkout}'s marker generation changed; inspect arc locus --json, then rerun release against its current marker.`);
}
async function leaveReleasedCheckout(ctx: LocusReleaseContext, target: string, primary: string): Promise<string | undefined> {
  if (!(await localPathContains(target, ctx.cwd))) return undefined;
  const destination = resolve(target) === resolve(primary) ? dirname(resolve(primary)) : primary;
  (ctx.chdir ?? process.chdir)(destination);
  return destination;
}
async function releaseCheckout(ctx: LocusReleaseContext, target: string, primary: string, spawned: boolean, expected: PresentMarker): Promise<void> {
  const options = { exec: ctx.exec, checkoutPath: target, primaryWorktreePath: primary, slots: ctx.projectionRemovalSlots,
    beforeRetire: () => revalidateReleaseEligibility(ctx, target, expected) };
  if (spawned) {
    const result = await removeWorktreeCheckout(options);
    if (result.kind === "refused") throw new Error(describeRemovalRefusal(result.check));
    if (result.kind === "failed") throw new Error(`Checkout removal failed at ${result.step}: ${result.detail}`);
    return;
  }
  const result = await releaseWorktreeCheckout(options);
  if (result.kind === "refused") throw new Error(describeRemovalRefusal(result.check));
  await options.beforeRetire();
  const removed = await removeWorktreeMarkerGeneration(target, expected.bytes);
  if (removed.kind !== "removed") throw new Error(`Checkout ${target}'s marker generation changed during release; inspect it, then retry.`);
}
async function revalidateReleaseEligibility(ctx: LocusReleaseContext, target: string, expected: PresentMarker): Promise<void> {
  const occupancy = await inspectCheckoutMarker({ cwd: target, store: ctx.store, identity: ctx.identity });
  if (occupancy.kind === "clear" || occupancy.kind === "unreadable") throw new Error(occupancy.kind === "unreadable" ? occupancy.reason : `Checkout ${target}'s marker disappeared. Inspect arc locus --json and retry release.`);
  if (!occupancy.marker.bytes.equals(expected.bytes)) throw new Error(`Checkout ${target}'s marker generation changed during release; inspect arc locus --json, then retry against its current marker.`);
  const authority = await releaseAuthority(ctx.store, ctx.identity, occupancy);
  if (authority !== null) throw new Error(authority);
  if (expected.marker.spawnedByArc) {
    const topology = await scanRegisteredWorktrees(ctx.exec);
    if (!topology.ok) throw new Error(`${topology.message}. Run again once Git lists the worktrees.`);
    const checkout = topology.worktrees.find(entry => resolve(entry.path) === resolve(target));
    if (checkout === undefined || checkout.primary) throw new Error(`Checkout ${target}'s registration changed during release; inspect arc locus --json, then retry.`);
    await requirePreservedDetachedHead(ctx.exec, checkout, ctx.baseBranch);
  }
  await revalidateMarker(target, expected);
}
async function requirePreservedDetachedHead(exec: GitExec, checkout: RegisteredWorktree, baseBranch: string): Promise<void> {
  if (!checkout.detached) return;
  const bases: string[] = [];
  for (const ref of [`refs/heads/${baseBranch}`, `refs/remotes/origin/${baseBranch}`]) {
    try {
      const result = await exec("git", ["--no-replace-objects", "rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd: checkout.path, objectAccess: "local-only" });
      const oid = result.stdout.trim();
      if (oid !== "") bases.push(oid);
    } catch (error) { if (!(error instanceof GitProcessError && error.exitCode === 1)) throw error; }
  }
  if (bases.length === 0) throw new Error(`No base ref resolves for ${baseBranch}; preserve detached HEAD with git switch -c <name>, then retry release.`);
  const result = await exec("git", ["--no-replace-objects", "rev-list", checkout.head, "--not", ...bases], { cwd: checkout.path, objectAccess: "local-only" });
  const commits = result.stdout.trim().split(/\s+/u).filter(Boolean);
  if (commits.length > 0) throw new Error(`Detached HEAD holds commits not on base: ${commits.join(", ")}; preserve them with git switch -c <name>, then retry arc locus release.`);
}
function refused(reason: string): Extract<LocusReleaseResult, { status: "refused" }> { return { status: "refused", reason }; }
