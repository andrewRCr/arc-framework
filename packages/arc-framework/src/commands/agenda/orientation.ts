/** Ordered orientation surfaces and compiler-known automatic-proceed constraints. */

import { compileAdvisoryOrientation } from "./advisories.js";
import { compileCheckoutOrientation } from "./checkout.js";
import { compileCleanupOrientation } from "./cleanup.js";
import { compileDirectionOrientation } from "./direction.js";
import { quoteShellArgument } from "../../lib/release/commit-message-retry.js";
import type { SessionAction } from "../../lib/session-init/actions.js";
import { pullResultNotices } from "../../lib/store/operational-sync.js";
import { parseLifecycleMetaContent } from "../../lib/store/lifecycle-meta-content.js";
import type { AgendaCompileInput, SyncChannels } from "./compile-input.js";
import { renderDegradedSlot, renderLocus, renderUnknownCheckout } from "./render.js";
import { renderAnswered } from "./progress.js";
import { compileSyncState, type AgendaSyncState } from "./sync-state.js";
import type { AgendaStep } from "./schema.js";

/**
 * one surface may contain both its narration and standing remedy offers. an informational one shows without stopping
 * `--next`. every other surface stops it.
 */
export interface OrientationSurface { id: string; steps: AgendaStep[]; informational?: boolean }
type Narration = Extract<AgendaStep, { type: "render" | "note" }>;

/** Stable surface order shared by every orientation-producing row. */
export const ORIENTATION_SURFACE_ORDER = [
  "header", "delivery-position", "locus", "direction", "degraded-slot", "worktree-diverged", "superseded", "branch-gone",
  "local-ahead", "worktree-behind", "worktree-remote-unavailable", "base-drift", "stale-base", "current-wu-reconcile",
  "user-references", "hooks-path", "store-sync", "no-upstream", "husk", "detached-head", "no-remote", "dirty",
  "retirements", "rename-moves", "stale-worktrees", "missing-folders", "branch-orphans", "reminder", "direction-first",
  "in-flight-work-units",
  "materializable-work-units", "materializable-errands", "housekeep", "concurrent-workload",
] as const;
const ORDER = new Map<string, number>(ORIENTATION_SURFACE_ORDER.map((id, index) => [id, index]));
const UNIVERSAL_DIAGNOSTIC_SLOTS = ["config", "domainRules"] as const;
const RESUME_SLOTS = ["worktree", "dirty", "baseDistance", "baseBranchSync", "user", ...UNIVERSAL_DIAGNOSTIC_SLOTS, "hooksPath",
  "currentWuReconcile", "userReferenceReconcile", "deliveryPosition", "currentHusk",
  "sweep", "orphanBranchSweep", "errandSweep", "errandState", "workUnitState"] as const;

/** Order whole surfaces while preserving their internal narration/remedy sequence. */
export function orderOrientationSurfaces(surfaces: OrientationSurface[]): AgendaStep[] {
  return [...surfaces].sort((left, right) => (ORDER.get(left.id) ?? ORDER.size) - (ORDER.get(right.id) ?? ORDER.size))
    .flatMap(surface => surface.steps);
}

/** Compile the shared orientation surfaces without selecting synchronization or a terminal gate. */
export function compileSessionOrientation(input: AgendaCompileInput, findings: Extract<AgendaStep, { type: "render" | "note" }>[], sync: AgendaSyncState = compileSyncState(input), consumed: { seed?: boolean; next?: boolean; start?: boolean } = { next: true }): OrientationSurface[] {
  return [...compileCoreOrientation(input, findings, sync, consumed), ...compileCheckoutOrientation(input, sync),
    ...compileDirectionOrientation(input.envelope.direction), ...compileCleanupOrientation(input), ...compileAdvisoryOrientation(input)];
}

/** Frame an explicit entry on checkout-local facts without work-unit or discovery surfaces. */
export function compileCheckoutSessionOrientation(input: AgendaCompileInput, channels: SyncChannels = "all",
  consumed: { seed?: boolean; next?: boolean; start?: boolean } = {}): OrientationSurface[] {
  const sync = compileSyncState(input, channels);
  const steps: AgendaStep[] = [renderHeader(input), ...publishedSurfaces(input)
    .filter(surface => surface.id === "hooks-path" || surface.id === "store-sync").flatMap(surface => surface.steps),
  ...compileDomainRuleWarnings(input), ...sync.unsettled, ...compileUnconsumedSignals(input, consumed)];
  const locus = renderLocus(input.envelope);
  if (locus !== null) steps.push(locus);
  const answered = renderAnswered(input);
  if (answered !== null) steps.push(answered);
  const unknownCheckout = renderUnknownCheckout(input.envelope.worktree);
  if (unknownCheckout !== null) steps.push(unknownCheckout);
  for (const name of ["worktree", "dirty", "baseDistance", "baseBranchSync", "user", ...UNIVERSAL_DIAGNOSTIC_SLOTS, "hooksPath"] as const) {
    const degraded = renderDegradedSlot(name, input.envelope[name]);
    if (degraded !== null) steps.push(degraded);
  }
  return [...steps.flatMap(step => step.type === "render" || step.type === "note" ? [{ id: step.surface, steps: [step] }] : []),
    ...compileCheckoutOrientation(input, sync)];
}

/** Collect core resume surfaces and findings for the shared ordered assembly. */
export function compileCoreOrientation(input: AgendaCompileInput, findings: Extract<AgendaStep, { type: "render" | "note" }>[], sync: AgendaSyncState = compileSyncState(input), consumed: { seed?: boolean; next?: boolean; start?: boolean } = { next: true }): OrientationSurface[] {
  const steps: AgendaStep[] = [...findings];
  const locus = renderLocus(input.envelope);
  if (locus !== null) steps.push(locus);
  const unknownCheckout = renderUnknownCheckout(input.envelope.worktree);
  if (unknownCheckout !== null) steps.push(unknownCheckout);
  for (const name of RESUME_SLOTS) {
    const degraded = renderDegradedSlot(name, input.envelope[name]);
    if (degraded !== null) steps.push(degraded);
  }
  steps.push(...compileDomainRuleWarnings(input), ...sync.unsettled);
  const answered = renderAnswered(input);
  return [informational(renderHeader(input)), ...publishedSurfaces(input),
    ...steps.flatMap(step => step.type === "render" || step.type === "note" ? [{ id: step.surface, steps: [step] }] : []),
    ...(answered === null ? [] : [informational(answered)]), ...compileUnconsumedSignals(input, consumed).map(informational)];
}

function informational(step: Narration): OrientationSurface {
  return { id: step.surface, steps: [step], informational: true };
}

function compileDomainRuleWarnings(input: AgendaCompileInput): AgendaStep[] {
  const domain = input.envelope.domainRules;
  return domain.ok ? domain.value.warnings.map(text => ({ type: "note", surface: "domain-rules", text })) : [];
}

function renderHeader(input: AgendaCompileInput): Narration {
  const { worktree, dirty } = input.envelope;
  const branch = worktree.ok ? ` · \`${worktree.value.branch ?? "detached HEAD"}\`` : "";
  const linked = worktree.ok && worktree.value.identity.kind === "linked" ? ` · \`worktree: ${worktree.value.identity.path}\`` : "";
  const state = dirty.ok ? ` · ${dirty.value.state === "dirty" ? "uncommitted changes" : "clean"}` : "";
  return { type: "render", surface: "header", text: `**ARC session initialized**${branch}${linked}${state}` };
}

function publishedSurfaces(input: AgendaCompileInput): OrientationSurface[] {
  const surfaces: OrientationSurface[] = [];
  const delivery = input.envelope.deliveryPosition;
  if (delivery?.ok && delivery.value !== null) surfaces.push(informational({ type: "render", surface: "delivery-position", text: delivery.value.line }));
  for (const [surface, slot] of [["current-wu-reconcile", input.envelope.currentWuReconcile],
    ["user-references", input.envelope.userReferenceReconcile]] as const) {
    if (slot?.ok && slot.value.recommendedAction === "surface") surfaces.push({ id: surface, steps: [{ type: "render", surface,
      text: guidanceText(slot.value.recommendedPromptText, slot.value.actions, slot.value.recommendedCommand) }],
    informational: surface === "current-wu-reconcile" && hasOnlyApplicableEdits(input) });
  }
  const hooks = input.envelope.hooksPath;
  if (hooks.ok && hooks.value.recommendedAction === "surface") surfaces.push({ id: "hooks-path",
    steps: [{ type: "render", surface: "hooks-path", text: hooks.value.recommendedPromptText }] });
  const store = storeSyncSurface(input);
  if (store !== null) surfaces.push(store);
  return surfaces;
}

/** applying offered edits is mechanical, while a held dependency edge, a blocked reconcile or a paused unit needs the person */
function hasOnlyApplicableEdits(input: AgendaCompileInput): boolean {
  const slot = input.envelope.currentWuReconcile;
  return slot?.ok === true && slot.value.status === "pending" && (slot.value.dependency.held?.length ?? 0) === 0
    && slot.value.actions?.some(action => action.argv?.includes("--apply")) === true;
}

function guidanceText(prompt: string, actions: readonly SessionAction[] | undefined, command: readonly string[] | null): string {
  const remedies = new Set(actions?.map(action => action.text));
  const published = command !== null && actions?.some(action => action.argv?.length === command.length
    && action.argv.every((part, index) => part === command[index]));
  if (command !== null && !published) remedies.add(command.map(quoteShellArgument).join(" "));
  return [prompt, ...[...remedies].filter(text => text !== prompt)].join("\n");
}

/** Name invocation intent that the selected row does not consume. */
export function compileUnconsumedSignals(input: Pick<AgendaCompileInput, "signals">, consumed: { seed?: boolean; next?: boolean; start?: boolean } = {}): Extract<AgendaStep, { type: "note" }>[] {
  const steps: Extract<AgendaStep, { type: "note" }>[] = [];
  const add = (text: string): void => { steps.push({ type: "note", surface: "unconsumed-signal", text }); };
  if (input.signals.seed !== undefined && !consumed.seed) add(`Entry seed '${input.signals.seed}' was not consumed; starting fresh work from it means spawning or checking out a new worktree and entering there.`);
  if (input.signals.next && !consumed.next) add("--next auto-proceeds only a design-unit resume.");
  if (input.signals.start !== undefined && !consumed.start) add(`Run arc-session --start '${input.signals.start}' on its own to vet that launch.`);
  return steps;
}

/**
 * permit only a requested, clean resume where nothing shown needs the person
 *
 * @param leading - synchronization prefix and context reads, where any offer or message stops
 * @param surfaces - orientation surfaces, where only an informational one does not stop
 */
export function canAutoProceed(input: AgendaCompileInput, leading: AgendaStep[], surfaces: OrientationSurface[],
  metaContent: string | null, projectedMetaContent: string | null): boolean {
  if (!input.signals.next || !input.envelope.dirty.ok || input.envelope.dirty.value.state !== "clean") return false;
  for (const content of new Set([metaContent, projectedMetaContent])) {
    if (content === null) return false;
    const meta = parseLifecycleMetaContent(content);
    if (!meta.success || meta.data.blockers !== null) return false;
  }
  return ![...leading, ...surfaces.filter(surface => !surface.informational).flatMap(surface => surface.steps)]
    .some(step => step.type === "offer" || step.type === "render" || step.type === "note");
}

function storeSyncSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.user;
  if (!slot.ok || slot.value === null || !("status" in slot.value)) return null;
  const value = slot.value;
  const quiet = (value.status === "noop" || value.status === "no-remote")
    && pullResultNotices(value).length === 0 && (value.advisories?.length ?? 0) === 0;
  if (quiet) return null;
  const text = [value.summary, ...(value.actions?.map(action => action.text) ?? [])].join("\n");
  return { id: "store-sync", steps: [{ type: "note", surface: "store-sync", text }],
    informational: value.status === "pulled" && value.actions === undefined };
}
