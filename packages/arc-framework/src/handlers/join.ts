/**
 * Handler for the `arc join` command.
 *
 * @module
 */

import { statePublisherNote } from "../commands/store-ports.js";
import { confirmPersonalIdentity } from "./identity-setup.js";
import * as p from "../lib/terminal.js";
import { joinIdentityPromptSite, joinIdentityInUsePromptSite } from "../prompts/identity-prompt-sites.js";
import { readFile, unlink, rmdir } from "node:fs/promises";

import { runJoin, runJoinReconfigure, readRecordedTools, buildPostJoinMessage } from "../commands/join.js";
import type { JoinPromptResult, JoinResult } from "../commands/join.js";
import { resolveJoinCommandInput, type JoinCommandOptions } from "../commands/join-input.js";
import { runJoinPrompts } from "../prompts/join-prompts.js";
import { getArcTemplatePath, getInternalTemplatePath, getRecipePath } from "../lib/paths.js";
import { claimedSkillNamesForCommand } from "../lib/template/claims-resolution.js";
import { listPackageFiles } from "../lib/template/package-listing.js";
import { loadRecipeFile } from "../lib/template/index.js";
import { getFrameworkVersion } from "../lib/version.js";
import { createIOContext } from "../lib/io-context.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { InputResolution } from "../lib/command-input/resolution.js";
import {
  requireArcProjectRoot, requireSetupGitRepo, resolveIdentityWithPrompt,
  isHandledError,
} from "./shared.js";

import type { GitExec } from "../lib/git/exec.js";
import { SlugSchema, type Slug } from "../lib/kernel/index.js";
import { createStore } from "../lib/store/create.js";
import { createDefaultStorePorts } from "../lib/store/default-ports.js";
import type { Store } from "../lib/store/contract.js";
import { bindStoreSyncPort, type PullResult, type StoreSyncPort } from "../lib/store/operational-sync.js";
import { consumePull, pullDesignation } from "../lib/store/pull-consumption.js";
import { describeStorePull, type StoreSessionInitUserValue } from "../lib/session-init/store-user-pull.js";
import { joinStoreDesignationSite } from "../prompts/join-store-designation.js";
import type { PromptRenderer } from "../lib/command-input/prompter.js";
import { offerStoreDesignation, type StoreDesignationPorts } from "./store-designation.js";

/** Optional backend bindings for the identity being set up. */
export interface JoinStorePorts {
  openStore?: (input: { cwd: string; exec: GitExec; identity: Slug }) => Store;
  sync?: (store: Store) => StoreSyncPort;
  execute?: StoreDesignationPorts["execute"];
  renderer?: PromptRenderer;
}

/** A cancelled or stopping pull prevents identity and workspace writes. */
export type JoinStorePullResult = StoreSessionInitUserValue | { status: "cancelled" | "stopped" } | null;

/** Pull the selected person's state and offer an explicit remote designation when required. */
export async function pullJoinStore(input: { cwd: string; exec: GitExec; identity: Slug | null; context: InteractionContext },
  ports: JoinStorePorts = {}): Promise<JoinStorePullResult> {
  if (input.identity === null) return null;
  const store = ports.openStore?.({ cwd: input.cwd, exec: input.exec, identity: input.identity })
    ?? createStore(createDefaultStorePorts({ checkoutRoot: input.cwd, exec: input.exec, identity: input.identity }));
  if (!store.capabilities.stateOffBranch) return null;
  const sync = ports.sync?.(store) ?? bindStoreSyncPort(store);
  const result = await sync.pull();
  const designation = pullDesignation(result);
  const value = reportJoinPull(result, designation !== undefined);
  if (designation === undefined) return value;
  const designated = await offerStoreDesignation(joinStoreDesignationSite, designation, input.cwd, input.context, ports);
  if (designated.status === "cancelled") return { status: "cancelled" };
  if (designated.status === "designated") return reportJoinPull(await sync.pull());
  if (designated.status === "failed") {
    const continuation = value.status === "stopped" ? "" : "; setup continues without that designation";
    p.log.warn(`${designated.argv.join(" ")} ${designated.reason}${continuation}. Resolve its output above, then run it again.`);
  }
  return value;
}

function reportJoinPull(result: PullResult, offeringDesignation = false): StoreSessionInitUserValue | { status: "stopped" } {
  const consumed = consumePull(result);
  if (consumed.kind === "stop") p.log.warn(consumed.reason);
  for (const notice of consumed.notices) {
    if (offeringDesignation && notice === consumed.designationNotice) p.log.info(notice);
    else p.log.warn(notice);
  }
  return consumed.kind === "stop" ? { status: "stopped" } : describeStorePull(result);
}

export type JoinOptions = JoinCommandOptions;

/** Pull through the selected identity's store before setting up the personal workspace. */
export async function handleJoin(opts: JoinOptions, context: InteractionContext, storePorts: JoinStorePorts = {}): Promise<void> {
  const io = createIOContext(context.subprocess);

  if (opts.reconfigure) {
    await handleJoinReconfigure(opts, context);
    return;
  }

  p.intro(`ARC Framework v${getFrameworkVersion()} \u2502 Join Project`);

  if (!(await requireSetupGitRepo(io.exec, "join"))) return;

  const cwd = requireArcProjectRoot();
  if (!cwd) return;
  const input = await resolveJoinCommandInput({
    options: opts,
    context,
    prompt: async (supplied) => runJoinPrompts(context, {
      suppliedRole: supplied.role,
      suppliedTools: supplied.tools,
    }),
    resolveIdentity: () => resolveIdentityWithPrompt(joinIdentityPromptSite, context, io.exec),
  });
  if (input.kind !== "resolved") {
    reportJoinInputFailure(input);
    return;
  }
  const prompts: JoinPromptResult = { role: input.value.role, tools: input.value.tools };
  const identityResult = input.value.identity ?? null;

  const templateDir = getArcTemplatePath();

  const spinner = p.spinner();
  const progress = { spinner, label: "Setting up developer workspace..." };
  spinner.start(progress.label);

  try {
    const skillNames = await loadJoinSkillNames(templateDir);
    const identity = identityResult === null ? null : SlugSchema.parse(identityResult);
    const store = identity === null ? undefined : storePorts.openStore?.({ cwd, exec: io.exec, identity })
      ?? createStore(createDefaultStorePorts({ checkoutRoot: cwd, exec: io.exec, identity }));
    if (store !== undefined) {
      const pulled = await pullJoinStore({ cwd, exec: io.exec, identity, context }, { ...storePorts, openStore: () => store });
      if (pulled?.status === "cancelled") { spinner.stop("Workspace setup cancelled."); return; }
      if (pulled?.status === "stopped") {
        spinner.stop("Workspace setup stopped. Resolve the reported state pull issue, then rerun `arc join`.");
        process.exitCode = 1;
        return;
      }
    }
    const result = await runJoin({
      cwd,
      io,
      templateDir,
      skillNames,
      internalTemplateDir: getInternalTemplatePath(),
      prompts,
      identityResult,
      store,
      confirmIdentityInUse: confirmPersonalIdentity(joinIdentityInUsePromptSite, context, storePorts.renderer, progress),
    });

    spinner.stop("Workspace setup complete.");
    reportOldSkills(result);
    const publisher = result.stateOffBranch ? `\n\n${await statePublisherNote(cwd)}` : "";
    p.note(buildPostJoinMessage(result) + publisher, "What's next");
  } catch (err) {
    spinner.stop("Setup failed.");
    if (isHandledError(err)) return;
    throw err;
  }

  p.outro("Done.");
}

async function loadJoinSkillNames(templateDir: string): Promise<readonly string[]> {
  const table = await loadRecipeFile(getRecipePath(), (path) => readFile(path, "utf-8"));
  const listing = await listPackageFiles(templateDir);
  return claimedSkillNamesForCommand(table, listing);
}

/** say how many old copies join removed, and name the ones it kept */
function reportOldSkills({ removedSkills, keptSkills }: Pick<JoinResult, "removedSkills" | "keptSkills">): void {
  if (removedSkills.length > 0) p.log.info(`${removedSkills.length} old skill(s) removed`);
  reportKeptSkills(keptSkills);
}

/** name the copies a tool switch left, so the person can move them */
function reportKeptSkills(kept: readonly string[]): void {
  if (kept.length === 0) return;
  p.log.warn(`Kept skill files that differ from the ones ARC installed for a tool you no longer use:\n${kept.map((dir) => `  ${dir}`).join("\n")}\n`
    + "Move them aside to stop that tool loading them.");
}

function reportJoinInputFailure(input: Exclude<InputResolution<unknown>, { kind: "resolved" }>): void {
  if (input.kind === "cancelled") return;
  if (input.kind === "unavailable") {
    p.log.error(`Missing required input: ${input.missing.map((item) => {
      const syntax = item.acceptedSyntax.length === 0 ? "" : ` (${item.acceptedSyntax.join(" or ")})`;
      return `${item.name}${syntax}`;
    }).join(", ")}`);
  } else {
    p.log.error(input.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("\n"));
  }
  process.exitCode = 1;
}

// --- Join Reconfigure path ---

async function handleJoinReconfigure(opts: JoinOptions, context: InteractionContext): Promise<void> {
  p.intro(`ARC Framework v${getFrameworkVersion()} \u2502 Reconfigure Workspace`);
  const io = createIOContext(context.subprocess);

  if (!(await requireSetupGitRepo(io.exec, "join"))) return;

  const cwd = requireArcProjectRoot();
  if (!cwd) return;

  // Read current role from git config
  let currentRole: "maintainer" | "contributor" = "maintainer";
  try {
    const result = await io.exec("git", ["config", "--get", "arc.role"]);
    const val = result.stdout.trim();
    if (val === "contributor") currentRole = "contributor";
  } catch {
    // Not set — default to maintainer
  }

  const currentTools = await readRecordedTools(io.exec);

  const input = await resolveJoinCommandInput({
    options: opts,
    context,
    prompt: async (supplied) => runJoinPrompts(context, {
      suppliedRole: supplied.role,
      suppliedTools: supplied.tools,
      currentRole,
      currentTools,
    }),
  });
  if (input.kind !== "resolved") {
    reportJoinInputFailure(input);
    return;
  }
  const prompts: JoinPromptResult = { role: input.value.role, tools: input.value.tools };

  // No-change detection
  if (
    prompts.role === currentRole &&
    prompts.tools.length === currentTools.length &&
    prompts.tools.every((t) => currentTools.includes(t))
  ) {
    p.log.info("Nothing to change — all settings match the current configuration.");
    p.outro("Done.");
    return;
  }

  const templateDir = getArcTemplatePath();

  const spinner = p.spinner();
  spinner.start("Reconfiguring workspace...");

  try {
    const result = await runJoinReconfigure({
      cwd,
      io,
      templateDir,
      skillNames: await loadJoinSkillNames(templateDir),
      prompts,
      previousTools: currentTools,
      removeIO: { access: io.access, unlink, rmdir },
    });

    spinner.stop("Workspace reconfiguration complete.");

    const parts: string[] = [];
    if (result.role !== currentRole) {
      parts.push(`Role: ${currentRole} → ${result.role}`);
    }
    if (result.removedSkills.length > 0) {
      parts.push(`${result.removedSkills.length} old skill(s) removed`);
    }
    if (result.tools.length > 0) {
      parts.push(`Skills generated for: ${result.tools.join(", ")}`);
    }

    if (parts.length > 0) {
      p.log.info(parts.join("\n"));
    }
    reportKeptSkills(result.keptSkills);

    if (result.tools.length > 0) {
      p.note("Restart your AI tool so updated skills are available.", "What's next");
    }
  } catch (err) {
    spinner.stop("Reconfiguration failed.");
    if (isHandledError(err)) return;
    throw err;
  }

  p.outro("Done.");
}
