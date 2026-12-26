/** Cleanup orientation with report-specific authorization and checkout boundaries. */
import { REMOVE_CHECKOUT, removeCheckoutCommand } from "../../lib/git/checkout-work.js";
import { quoteShellArgument } from "../../lib/release/commit-message-retry.js";
import type { SessionAction } from "../../lib/session-init/actions.js";
import type { OrphanBranchReport } from "../../lib/session-init/orphan-branch-sweep.js";
import type { StaleWorktreeSweepResult } from "../../lib/session-init/stale-worktree-sweep.js";
import { workUnitTeardownAction } from "../../lib/session-init/actions.js";
import { agendaQuestionKey, buildAgendaArgv } from "./argv.js";
import type { AgendaCompileInput } from "./compile-input.js";
import type { OrientationSurface } from "./orientation.js";
import type { AgendaStep, OfferChoice } from "./schema.js";

/** Compile cleanup narration and standing choices without executing any remedy. */
export function compileCleanupOrientation(input: AgendaCompileInput): OrientationSurface[] {
  const husk = currentHuskSurface(input);
  const retirement = retirementSurface(input);
  const renames = renameMovesSurface(input);
  const worktrees = staleWorktreeSurface(input);
  const missing = missingFoldersSurface(input);
  const orphans = orphanBranchesSurface(input);
  return [husk, retirement, renames, worktrees, missing, orphans].filter(surface => surface !== null);
}

function currentHuskSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.currentHusk;
  if (!slot?.ok || slot.value === null) return null;
  const { subject, branch, stamp, worktreePath } = slot.value;
  if (stamp.kind === "manual-only") return { id: "husk", steps: [{ type: "render", surface: "husk",
    text: `**Husk:** ${stamp.reason}. ${manualHuskCleanup(worktreePath, savesProjection(input))}` }] };
  const argv = ["arc", "teardown", subject.uid ?? subject.name, "--husk", worktreePath];
  const command = `${workUnitTeardownAction(subject.uid ?? subject.name).text} --husk ${quoteShellArgument(worktreePath)}`;
  const authorization = stamp.authorization;
  const remote = stamp.remoteRef?.disposition ?? "absent";
  const steps: AgendaStep[] = [{ type: "render", surface: "husk",
    text: `**Husk:** \`${subject.name}\` (\`${branch}\`) — ${authorization}; remote \`${remote}\`; pending physical teardown. From outside this worktree run \`${command}\`.` }];
  const frame = input.envelope.derivedLocusState;
  const checkout = frame.ok ? frame.value.primaryAvailability.checkoutPath : null;
  if (checkout !== null) steps.push({ type: "offer", id: agendaQuestionKey("husk", "teardown", subject.name), ask: "orientation",
    text: "Clean up this husk?", choices: [cleanupChoice(input, { text: command, argv, checkout }, true)] });
  return { id: "husk", steps };
}


type PublishedCommand = Omit<SessionAction, "argv"> & { argv: readonly string[] };

function cleanupChoice(input: AgendaCompileInput, action: PublishedCommand, handoff = false): OfferChoice {
  return cleanupActionChoice(input, action.text, [action], handoff);
}

function cleanupActionChoice(input: AgendaCompileInput, label: string, actions: readonly PublishedCommand[], handoff = false): OfferChoice {
  return { kind: "actions", label, accepts: [], actions: actions.map(action => ({ ...action, argv: [...action.argv] })),
    then: handoff ? { kind: "handoff" } : { kind: "recompile", argv: buildAgendaArgv(input.signals, input.answers, { dropNext: true }) } };
}

/** Offer only published executable folder remedies; text-only repairs remain manual. */
export function missingFolderCleanupChoices(input: AgendaCompileInput, actions: readonly SessionAction[]): OfferChoice[] {
  return actions.flatMap(action => action.argv === undefined ? [] : [cleanupChoice(input, { ...action, argv: action.argv })]);
}

function cleanupSurface(surface: string, text: string, choices: OfferChoice[]): OrientationSurface {
  const steps: AgendaStep[] = [{ type: "render", surface, text }];
  if (choices.length > 0) steps.push({ type: "offer", id: agendaQuestionKey(surface, "cleanup"), ask: "orientation",
    text: "Choose a cleanup action when ready.", choices });
  return { id: surface, steps };
}

function retirementSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.sweep;
  if (!slot?.ok || slot.value.retirements.length === 0) return null;
  const reports = slot.value.retirements;
  const lines = [`**Landed retirement cleanup:** ${reports.length} design unit(s) have authoritative cleanup residue:`];
  const choices: OfferChoice[] = [];
  for (const report of reports) {
    if (report.status === "blocked") {
      const repair = report.repair === undefined ? "" : `: ${report.repair}`;
      lines.push(`- \`${report.subject.slug}\` (\`${report.subject.branch}\`) — ${report.reason}${repair}; surfaced without an action`);
      continue;
    }
    const { subject, successorReadiness } = report.lifecycle;
    lines.push(`- \`${subject.slug}\` (\`${subject.branch}\`) → clean up? \`${report.teardown.text}\``);
    choices.push(cleanupChoice(input, report.teardown));
    if (successorReadiness.remedy !== null) {
      lines.push(`  - Ready successor: \`${successorReadiness.remedy.text}\``);
      choices.push(cleanupChoice(input, successorReadiness.remedy, true));
    } else if (successorReadiness.candidates.length > 0) {
      lines.push(`  - Ready successors: ${successorReadiness.candidates.map(name => `\`${name}\``).join(", ")}; no default selected`);
    }
  }
  return cleanupSurface("retirements", lines.join("\n"), choices);
}


function renameMovesSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.sweep;
  if (!slot?.ok || slot.value.renameMoves.length === 0) return null;
  const frame = input.envelope.derivedLocusState;
  const checkout = frame.ok && frame.value.entering.kind === "selected" ? frame.value.entering.row.checkout.path : null;
  const moves = slot.value.renameMoves;
  const lines = [`**Deferred rename moves:** ${moves.length} renamed worktree path(s) lag:`];
  const choices: OfferChoice[] = [];
  for (const move of moves) {
    if (move.actions.length === 0) {
      lines.push(`- \`${move.from}\` → \`${move.to}\`; ${move.remedy.text} Surfaced without an action.`);
      continue;
    }
    lines.push(`- \`${move.from}\` → \`${move.to}\`; ${move.remedy.text}`);
    if (move.actions.length === 1) {
      choices.push(cleanupActionChoice(input, move.remedy.text, [{ ...move.actions[0], checkout: move.to }]));
    } else if (checkout !== null && checkout !== move.from) {
      const [gitMove, replay] = move.actions;
      choices.push(cleanupActionChoice(input, move.remedy.text, [
        { ...gitMove, checkout }, { ...replay, checkout: move.to },
      ]));
    }
  }
  return cleanupSurface("rename-moves", lines.join("\n"), choices);
}


type WorktreeReport = StaleWorktreeSweepResult["worktrees"][number];

function enteringCheckout(input: AgendaCompileInput): { path: string; primary: boolean } | null {
  const frame = input.envelope.derivedLocusState;
  return frame.ok && frame.value.entering.kind === "selected" ? frame.value.entering.row.checkout : null;
}

function staleWorktreeSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.sweep;
  if (!enteringCheckout(input)?.primary || !slot?.ok || slot.value.worktrees.length === 0) return null;
  const reports = slot.value.worktrees;
  const lines = [`**Stale worktrees:** ${reports.length} shipped worktree(s) or stamped husk(s) linger:`];
  const choices: OfferChoice[] = [];
  for (const report of reports) {
    lines.push(worktreeReportLine(report, savesProjection(input)));
    choices.push(...worktreeCommands(report).map(action => cleanupChoice(input, action)));
  }
  return cleanupSurface("stale-worktrees", lines.join("\n"), choices);
}

function worktreeRemedies(report: WorktreeReport): readonly { text: string; argv?: readonly string[]; checkout?: string }[] {
  return report.kind !== "husk" && report.teardown !== undefined ? [report.teardown] : report.actions ?? [];
}

function worktreeCommands(report: WorktreeReport): PublishedCommand[] {
  if (report.decision.action !== "removable") return [];
  if (report.kind === "husk" && (report.stamp.kind === "manual-only" || report.subject.kind === "errand")) return [];
  return worktreeRemedies(report).flatMap(action => action.argv === undefined ? [] : [{ ...action, argv: action.argv }]);
}

function worktreeReportLine(report: WorktreeReport, saves: boolean): string {
  const external = report.decision.action === "external";
  const remedies = worktreeRemedies(report).map(action => external && action.checkout !== undefined
    ? `\`${action.text}\` in \`${action.checkout}\`` : `\`${action.text}\``).join(external ? " or " : "; ");
  const manual = report.kind === "husk" && (report.stamp.kind === "manual-only" || report.decision.action === "outside"
    || report.subject.kind === "errand");
  const moved = manual ? report.movedHead : undefined;
  return `- ${worktreeLabel(report)} — ${moved === undefined ? "" : "HEAD moved; "}${worktreeDisposition(report)}`
    + (remedies === "" ? "" : `; ${remedies}`)
    + (manual && holdsCheckout(report) ? `; ${INNER_CHECKOUT_GUIDANCE}` : "")
    + (moved !== undefined ? `; ${movedHuskGuidance(report.worktreePath, moved)}`
      : manual && !holdsCheckout(report) ? `; ${manualHuskCleanup(report.worktreePath, saves)}` : "");
}

function holdsCheckout(report: WorktreeReport): boolean {
  return report.decision.action === "blocked" && report.decision.reason === "nested-checkout";
}

/** stands in for the removal steps, which would delete the inner checkout too */
const INNER_CHECKOUT_GUIDANCE = "Another checkout is inside it, and removing this one would delete that one too."
  + " Find it with `git worktree list`, save any work there, including edits `git status` leaves out, and remove it with"
  + ` \`${REMOVE_CHECKOUT}\`; the next session start gives the steps for this one.`;

/** a moved HEAD can hold commits nothing else does, so the removal steps wait until it is back at the stamped commit;
 * git replaces an ignored file on a switch without asking, so the printed one tells it to refuse */
function movedHuskGuidance(worktreePath: string, moved: { stamped: string; current: string }): string {
  const path = quoteShellArgument(worktreePath);
  return `Its HEAD is at \`${moved.current}\`, not the commit its teardown stamped, and removing it now could lose commits.`
    + ` List every commit no local branch holds with \`git -C ${path} log --oneline HEAD --not --branches\`, and keep any`
    + ` you want by creating a branch for it. Then run \`git -C ${path} switch --detach --no-overwrite-ignore`
    + ` ${quoteShellArgument(moved.stamped)}\`; the next session start gives the removal steps.`;
}

function manualHuskCleanup(worktreePath: string, saves: boolean): string {
  const path = quoteShellArgument(worktreePath);
  const preserve = saves
    ? "Before manual cleanup, run `arc save` in the husk; it saves only the records projected there, and if it refuses"
      + " there, copy out by hand the files you want."
    : "Before manual cleanup, copy out by hand the files you want; this storage backend has no save for them.";
  return `Inspect this husk before making a manual decision to remove it. ${preserve}`
    + ` Find any checkout inside it with \`git worktree list\`, and clean that one up the same way first. \`git -C ${path} ls-files -v\``
    + " starts a line with `S` or a lowercase letter for each file whose edits Git doesn't report, so check those files by hand."
    + ` List every other file with \`git -C ${path} status --ignored --untracked-files=all\` and every commit no`
    + ` local branch holds with \`git -C ${path} log --oneline HEAD --not --branches\`, and keep any you want, a`
    + " commit by creating a branch for it, before removing it. Then from the primary checkout have its lock's owner run "
    + `\`git worktree unlock ${path}\` if locked, followed by \`${removeCheckoutCommand(worktreePath)}\`.`;
}

// Only a store that keeps state off the branch can save a husk's projected records.
function savesProjection(input: AgendaCompileInput): boolean {
  return input.entry.store?.capabilities.stateOffBranch === true;
}

/** An ARC-marked checkout publishes its own commands, which are alternatives; only an unmarked one is left to manual removal. */
function externalDisposition(report: WorktreeReport): string {
  const remedies = worktreeRemedies(report);
  if (report.kind === "husk" || remedies.length === 0) {
    return "externally managed or anchored, with no ARC cleanup command here; inspect it before any manual removal";
  }
  const release = remedies.some(action => action.argv?.[1] === "locus" && action.argv[2] === "release")
    ? " (`arc locus release` gives up the checkout and removes one ARC created)" : "";
  return `ARC-marked with no cleanup driver here; use one of its commands rather than removing it by hand${release}`;
}

function worktreeLabel(report: WorktreeReport): string {
  switch (report.kind) {
    case "branched": return `\`${report.branch}\``;
    case "detached": return `\`design unit ${report.workUnit}\` at \`${report.worktreePath}\``;
    case "husk": return huskLabel(report);
  }
}

function huskLabel(report: Extract<WorktreeReport, { kind: "husk" }>): string {
  if (report.completedWorkUnit !== null) return `\`design unit ${report.completedWorkUnit}\``;
  switch (report.subject.kind) {
    case "work-unit": return `\`design unit ${report.subject.name}\``;
    case "branch": return `\`branch husk ${report.subject.ref}\``;
    case "errand": return `\`errand husk ${report.subject.slug}\``;
  }
}

function worktreeDisposition(report: WorktreeReport): string {
  if (report.kind === "husk" && report.stamp.kind === "manual-only") return `${report.stamp.reason}; cleanup requires a manual decision`;
  if (report.kind === "husk" && report.subject.kind === "errand") return "no shipped cleanup driver; surfaced for manual-only cleanup";
  if (report.kind === "husk" && report.unfinishedRelease === true) {
    return "an earlier teardown did not finish releasing its projected files; retry it from here, and if it refuses, make the repair it names";
  }
  const decision = report.decision;
  switch (decision.action) {
    case "removable": return removableWorktreeDisposition(report);
    case "blocked": return `${blockedReasonText(decision.reason, report.kind === "husk")}; surfaced, not removed`;
    case "external": return externalDisposition(report);
    case "outside": return "untrusted terminal evidence; surfaced for manual-only cleanup";
  }
}


function missingFoldersSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.sweep;
  if (!enteringCheckout(input)?.primary || !slot?.ok || slot.value.missingFolders.length === 0) return null;
  const reports = slot.value.missingFolders;
  const lines = [`**Missing worktree folders:** ${reports.length} registration(s) have no folder:`];
  for (const report of reports) {
    lines.push(`- \`${report.worktreePath}\` (${report.outcome}): ${report.actions.map(action => action.text).join("\n  ")}`);
  }
  return cleanupSurface("missing-folders", lines.join("\n"), missingFolderCleanupChoices(input, reports.flatMap(report => report.actions)));
}


function orphanBranchesSurface(input: AgendaCompileInput): OrientationSurface | null {
  const slot = input.envelope.orphanBranchSweep;
  if (!enteringCheckout(input)?.primary || !slot?.ok) return null;
  const reports = slot.value.orphans, warnings = orphanSweepWarnings(input);
  if (reports.length === 0 && warnings.length === 0) return null;
  const heading = reports.length > 0 ? `**Branch orphans:** ${reports.length} stale local branch(es) with a deleted upstream linger:`
    : "**Branch orphans:** the sweep could not finish, so stale branches may be unlisted:";
  return cleanupSurface("branch-orphans", [heading, ...reports.map(orphanReportLine), ...warnings].join("\n"),
    reports.flatMap(report => orphanCommands(report).map(action => cleanupChoice(input, action))));
}

/** A completed orphan sweep's warnings, which name a repair even when no orphan row is listed. */
function orphanSweepWarnings(input: AgendaCompileInput): string[] {
  const slot = input.envelope.orphanBranchSweep;
  return slot?.ok ? (slot.value.warnings ?? []).map(warning => `- Orphan sweep warning: ${warning}`) : [];
}

function orphanRemedies(report: OrphanBranchReport): readonly { text: string; argv?: readonly string[]; checkout?: string }[] {
  if (report.merged === null) return [];
  return report.shippedWorkUnit !== null && report.teardown !== undefined ? [report.teardown] : report.actions ?? [];
}

function orphanCommands(report: OrphanBranchReport): PublishedCommand[] {
  if (report.merged !== true && report.shippedWorkUnit === null) return [];
  return orphanRemedies(report).flatMap(action => action.argv === undefined ? [] : [{ ...action, argv: action.argv }]);
}

function orphanDisposition(report: OrphanBranchReport): string {
  if (report.shippedWorkUnit !== null) {
    return `design unit shipped${report.merged ? "" : ", but could not confirm this branch merged"} → clean up?`;
  }
  if (report.merged === true) return "merged to base → remove?";
  return report.merged === null ? "remote evidence unavailable; no cleanup authority"
    : "could not confirm it merged; surfaced, not removed (never -D)";
}

function orphanReportLine(report: OrphanBranchReport): string {
  const remedies = orphanRemedies(report).map(action => `\`${action.text}\``).join("; ");
  return `- \`${report.branch}\` — ${orphanDisposition(report)}${remedies === "" ? "" : `; ${remedies}`}`;
}


function removableWorktreeDisposition(report: WorktreeReport): string {
  switch (report.kind) {
    case "branched": return "clean & merged → clean up?";
    case "detached": return "ended & detached, clean & merged → clean up?";
    case "husk": return "stamped husk, clean & exact HEAD → clean up?";
  }
}

function blockedReasonText(reason: string, husk: boolean): string {
  if (husk && reason === "uncommitted") return "dirty";
  if (reason === "user-surfaces") return "user surfaces not reconciled";
  if (reason === "unmerged") return "could not confirm it merged";
  if (reason === "head-moved") return "HEAD moved";
  if (reason === "nested-checkout") return "another checkout inside it";
  return reason;
}
