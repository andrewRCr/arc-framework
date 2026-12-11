/**
 * The two foot-gun guard predicates — `name-collision` and `worktree-occupancy`.
 *
 * Both close the live foot-guns the lifecycle reform exists to fix, and both
 * resolve from meta + location only — **never** `git branch` / `git log`
 * inference — so they stay arc-backend-safe.
 *
 * - **name-collision** — `start <name>` against an existing work unit must
 *   *graduate, not scaffold*. {@link hasNameCollision} is the predicate the
 *   `start` dispatcher reads to route to the graduate arm; {@link
 *   nameCollisionGuard} wires it onto the create-new edge as the belt-and-braces
 *   rejection (a forced scaffold over an existing name never lands a second meta).
 * - **worktree-occupancy** — one active work unit per worktree.
 *   {@link makeWorktreeOccupancyGuard} composes the active-meta
 *   reader (the same one session-init's active-resolution uses) with the
 *   slug→state derivation, rejecting when the worktree already holds a *different*
 *   work unit in an occupying state (`planning` / `active` / `integrating`)
 *   backing another branch. It is deliberately **not** `isOccupied(index, slug)`
 *   alone — that is slug-scoped and index-global, blind to "what else lives in
 *   *this* worktree".
 *
 * These are the index-aware / IO guards the executor leaves to its caller:
 * {@link buildFootgunGuards} assembles them into the
 * `guardValidators` map `executeTransition` merges over its pure defaults.
 *
 * @module
 */

import { inspectCheckoutMarker, type MarkerOccupancy } from "../locus/marker-occupancy.js";
import { decodeWorktreeMarkerOwnership } from "../git/worktree-marker.js";
import { ownedInFlight, type UnboundMarkerClassification } from "../locus/unbound-marker.js";
import { sameReference } from "../store/identity.js";
import { resolveCurrentWorkUnit } from "../store/current-work-unit.js";
import type { Store } from "../store/contract.js";
import type { StoreRecord } from "../store/read.js";
import { usesOffBranchState } from "../store/lifecycle-write.js";
import { checkAdvancingPause } from "../store/lifecycle-pause.js";
import type { MetaFileCandidate } from "../../commands/active/types.js";
import type { ReaderResult } from "../active/meta-reader.js";
import type { GuardValidator, GuardResult } from "./lifecycle-executor.js";
import type { LifecycleIndex } from "./lifecycle-index.js";
import { deriveState, resolveSlugState } from "./lifecycle-resolver.js";
import { resolveLifecyclePosition } from "./lifecycle-state.js";

/** `meta-<slug>.md` filename shape; capture group 1 is the slug. */
const META_FILENAME_RE = /^meta-(.+)\.md$/u;

/**
 * Whether `slug` already names a resolvable work unit anywhere in the lifecycle
 * — the `start` collision signal. `true` means `start <slug>` must route to
 * graduate (relocate the existing stub onto its branch), never scaffold a fresh
 * one over it. Pure over the built index.
 *
 * @param index - The lifecycle-complete index from `buildLifecycleIndex`.
 * @param slug - The work-unit slug `start` was invoked with.
 * @returns Whether a work unit already exists for the slug.
 */
export function hasNameCollision(index: LifecycleIndex, slug: string): boolean {
  return resolveSlugState(index, slug) !== "nonexistent";
}

/**
 * The `name-collision` guard — rejects a create-new (`start` from nonexistent)
 * edge when the slug in fact already exists. In normal dispatch the executor's
 * state resolution already routes an existing slug to its graduate edge, so this
 * guard is the defensive floor: a create-new forced against a live name is
 * refused rather than mis-scaffolding a second meta.
 */
export const nameCollisionGuard: GuardValidator = ({ index, slug }) =>
  hasNameCollision(index, slug)
    ? {
        ok: false,
        message: `\`${slug}\` already exists — \`start\` graduates an existing design unit, never scaffolds over it.`,
      }
    : { ok: true };

/** The derived states in which a work unit occupies a branch / worktree. */
const OCCUPYING = new Set(["planning", "active", "integrating"]);

/** Recover a candidate's slug from its `meta-<slug>.md` filename, or `null` for an unmatched filename. */
function candidateSlug(candidate: MetaFileCandidate): string | null {
  return META_FILENAME_RE.exec(candidate.filename)?.[1] ?? null;
}

/** Dependencies for {@link makeWorktreeOccupancyGuard}. */
export interface WorktreeOccupancyDeps {
  identity?: string;
  /** The same operational store bound by the lifecycle invocation. */
  store?: Store;
  /** The worktree root whose `active/` is checked for occupancy. */
  cwd: string;
  /**
   * The active-meta reader (production binds
   * `readActiveMetaCandidates`); injected for testability and to keep the guard
   * off the filesystem directly.
   */
  readActiveMetaCandidates: (cwd: string) => Promise<ReaderResult>;
}

/**
 * Whether a transition materializes the WU's `active/` presence in the *current*
 * checkout — the only case the occupancy check is meaningful for. The signals are
 * `inputs.worktreeOp.{inPlace, createBranch}` (see {@link ReconcileWorkUnitWorktreeOp}):
 *
 * - **in-place** (`inPlace === true`, the `--here` arms) — `git checkout [-b]`
 *   lands the WU in the current checkout. Materializes here.
 * - **fresh spawn that creates its branch** (`createBranch !== false`, the
 *   create-new / graduate arms) — the `scaffold` / `relocate` artifacts leg runs
 *   in the *current* checkout (scaffold-into-`active/` or `git mv backlog →
 *   active`) *before* the worktree spawns, so a second meta lands in this
 *   `active/`. Materializes here — the live two-metas foot-gun that broke the
 *   release wrapper.
 * - **fresh spawn that re-attaches an existing branch** (`createBranch === false`,
 *   resume / start@parked) — the authoritative artifacts ride the preserved
 *   branch; the spawn only `git worktree add`s it elsewhere. Nothing lands in the
 *   current `active/`, so a current occupant is no collision with the spawn target.
 *   The **sole exempt case**.
 *
 * A non-spawn / absent worktree op enforces (safe default).
 */
function materializesInCurrentCheckout(inputs: {
  worktreeOp?: { mutation: string; inPlace?: boolean; createBranch?: boolean };
  materializesCurrentCheckout?: boolean;
}): boolean {
  if (inputs.materializesCurrentCheckout !== undefined) return inputs.materializesCurrentCheckout;
  const op = inputs.worktreeOp;
  if (op?.mutation !== "spawn") return true;
  if (op.inPlace === true) return true;
  return op.createBranch !== false;
}

/**
 * Build the `worktree-occupancy` guard — rejects materializing a work unit into a
 * checkout that already holds a *different* one in an occupying state backing
 * another branch (the live foot-gun that put two metas in `active/` and broke the
 * release wrapper).
 *
 * Enforced whenever the transition lands the WU's `active/` in the *current*
 * checkout ({@link materializesInCurrentCheckout}): the in-place (`--here`) arms,
 * and the branch-creating fresh spawns (create-new / graduate, whose
 * `scaffold` / `relocate` leg writes the base `active/` before the worktree
 * spawns). The **only** exemption is a fresh spawn that re-attaches an existing
 * branch (resume / start@parked) — its artifacts ride the preserved branch and
 * never touch the current `active/`, so enforcing there would over-reject.
 *
 * Reads the worktree's active-meta candidates, derives each one's state from its
 * `(phase, location)` (never `git branch` inference), and rejects on the first
 * foreign occupant. Operational occupancy matches the selected primary's UID;
 * materialize alone may bind an eligible unbound marker.
 *
 * @param deps - The worktree root and the injected active-meta reader.
 * @returns An async guard validator.
 */
export function makeWorktreeOccupancyGuard(deps: WorktreeOccupancyDeps): GuardValidator {
  return async ({ slug, inputs, primary, admitUnbound }) => {
    // A fresh spawn that re-attaches an existing branch lands nothing in this
    // checkout, so a current occupant is no collision; every other placement
    // (in-place, or a branch-creating spawn) materializes here and is checked.
    if (!materializesInCurrentCheckout(inputs)) return { ok: true };

    if (deps.store !== undefined) return readStoreOccupancy({ cwd: deps.cwd, store: deps.store, slug, identity: deps.identity, primary, admitUnbound });
    const { candidates } = await deps.readActiveMetaCandidates(deps.cwd);

    for (const candidate of candidates) {
      const cSlug = candidateSlug(candidate);
      if (cSlug === slug) continue; // the target work unit itself

      const state = deriveState(
        resolveLifecyclePosition({ path: candidate.path, state: candidate.state }),
      );
      if (!OCCUPYING.has(state)) continue;

      const name = cSlug ?? candidate.branch ?? candidate.filename;
      return {
        ok: false,
        message:
          `worktree already holds an active design unit \`${name}\` (${state}) on branch ` +
          `\`${candidate.branch ?? "?"}\` — one active design unit per worktree.`,
      };
    }
    return { ok: true };
  };
}

/**
 * Assemble the index-aware / IO guard validators — the foot-gun guards the
 * executor leaves to its caller — into the map `executeTransition` merges over
 * its pure defaults.
 *
 * @param deps - The worktree-occupancy guard's dependencies.
 * @returns The `name-collision` + `worktree-occupancy` validators.
 */
export function buildFootgunGuards(
  deps: WorktreeOccupancyDeps,
): {
  "name-collision": GuardValidator;
  "worktree-occupancy": GuardValidator;
} {
  return {
    "name-collision": nameCollisionGuard,
    "worktree-occupancy": makeWorktreeOccupancyGuard(deps),
  };
}

/** Bind the authoritative pause gate for advancing work, dormant before the flip.
 * @param store - Store selected by the invocation.
 * @param basis - Exact primary version used by the store transition.
 * @returns Guard that names the resume action for every present pause.
 */
export function makePauseGuard(store?: Store, basis?: StoreRecord): GuardValidator {
  return async ({ slug }) => {
    if (store === undefined || !usesOffBranchState(store)) return { ok: true };
    const checked = await checkAdvancingPause(store, slug, basis);
    return checked.status === "clear" ? { ok: true } : { ok: false, message: checked.reason,
      ...(checked.remedy === undefined ? {} : { remedy: checked.remedy }) };
  };
}

interface StoreOccupancyInput { cwd: string; store: Store; slug: string; identity?: string; primary?: StoreRecord; admitUnbound?: boolean }
/** Enforce identity-based occupancy using the bound store's resolver. */
async function readStoreOccupancy(input: StoreOccupancyInput): Promise<GuardResult> {
  const offBranch = usesOffBranchState(input.store);
  const marker = offBranch ? await inspectCheckoutMarker(input) : { kind: "clear" as const };
  const admitted = admitMarkerOccupancy(input, marker);
  if (!admitted.ok) return admitted;
  const current = await resolveCurrentWorkUnit(input);
  if (current.status === "unbound") return admitted.bind !== undefined && canBindUnbound(input, current.unbound)
    ? admitted : { ok: false, message: current.unbound.reason };
  if (current.status === "none" && current.warnings.length === 0) return admitted;
  if (current.status !== "resolved" || current.candidate.record === undefined) return {
    ok: false, message: `Unable to resolve this checkout's design-unit occupancy. ${current.warnings.join(" ")}`,
  };
  const name = current.candidate.reference.owner.name;
  const own = offBranch ? input.primary !== undefined && sameReference(input.primary.reference, current.candidate.reference) : name === input.slug;
  if (own || (!offBranch && !OCCUPYING.has(current.candidate.record.state?.toLowerCase() ?? ""))) return admitted;
  return {
    ok: false,
    message: `worktree already holds an active design unit \`${name}\` — one active design unit per worktree.`,
  };
}
function admitMarkerOccupancy(input: StoreOccupancyInput, occupancy: MarkerOccupancy): GuardResult {
  if (occupancy.kind === "clear") return { ok: true };
  if (occupancy.kind === "unbound" && canBindUnbound(input, occupancy.unbound)) return { ok: true, bind: { expected: occupancy.marker.bytes } };
  if (occupancy.kind === "occupied" && markerBelongsToPrimary(input.primary, occupancy)) return { ok: true };
  return { ok: false, message: occupancy.reason };
}
function canBindUnbound(input: StoreOccupancyInput, unbound: UnboundMarkerClassification): boolean {
  if (!input.admitUnbound || input.primary === undefined || input.identity === undefined) return false;
  return ownedInFlight(input.primary, input.identity) && unbound.exit.kind === "bind"
    && sameReference(input.primary.reference, unbound.exit.reference);
}
function markerBelongsToPrimary(primary: StoreRecord | undefined, occupancy: Extract<MarkerOccupancy, { kind: "occupied" }>): boolean {
  const uid = primary?.reference.owner.type === "work-item" ? primary.reference.owner.uid : undefined;
  const ownership = decodeWorktreeMarkerOwnership(occupancy.marker.marker);
  return uid !== undefined && occupancy.marker.marker.husk === undefined && ownership.kind === "current"
    && ownership.subject.kind === "work-unit" && ownership.subject.uid === uid;
}
