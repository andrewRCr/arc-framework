/**
 * Handlers for `arc user` subcommands.
 *
 * @module
 */

import { openDefaultStore } from "./lifecycle-shared.js";
import { handleStoreInboxRemove } from "./user-inbox-remove-store.js";
import { runLegacyStoreUserReferenceReconcile } from "./user-reference-legacy-store.js";
import { resolvePersonalPaths } from "../lib/personal-paths.js";
import { runStoreUserReferenceReconcileCommand } from "./user-reference-store.js";
import type { StoreRefusal } from "../lib/store/refusal.js";


import type { InboxHandlerPorts } from "./inbox-runtime.js";
import * as p from "../lib/terminal.js";
import { z } from "zod";
import { UserInboxRemoveInputSchema, type UserInboxRemoveOptions } from "./user-inbox-remove-input.js";

export { UserInboxRemoveInputSchema, type UserInboxRemoveOptions } from "./user-inbox-remove-input.js";

import {
  runUserSave, runUserAdd,
  runUserSessionInitStatus, runUserStatus,
  buildSaveSummary,
  buildUserSessionInitStatusSummary, buildUserStatusSummary,
  hasSaveWarnings,
} from "../commands/user.js";
import { normalizeCommandIdentity } from "../lib/command-input/identity.js";
import { SlugSchema } from "../lib/kernel/index.js";
import {
  declareCliOptionSite,
  type CommandInputDeclaration,
} from "../lib/command-input/declaration.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { resolveReconcileCurrentWorkUnit } from "./user-reference-current-work-unit.js";
import type { Store } from "../lib/store/contract.js";
import { resolveCurrentWuName } from "../lib/user-sync/index.js";
import { formatError, UserFacingError } from "../lib/errors.js";
import { type ArcErrorCode } from "../lib/kernel/errors.js";
import { getInternalTemplatePath, resolveArcRoot } from "../lib/paths.js";
import { createGitExec, createRawGitExec, createUserIOContext } from "../lib/io-context.js";
import {
  type InteractionContext,
} from "../lib/command-input/interaction-context.js";
import { createSyncOutput, type SyncOutput } from "../lib/sync-output.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { userAddIdentityInUsePromptSite } from "../prompts/identity-prompt-sites.js";
import { confirmPersonalIdentity } from "./identity-setup.js";
import {
  enumerateGitTransitionRecords,
} from "../lib/work-unit/git-transition-record-enumeration.js";
import {
  hasUserReferenceRepairs,
  materializeUserReferenceAuthority,
  planUserReferenceReconcile,
  type UserReferenceEvidenceAuthorityResult,
} from "../lib/user-reference-reconcile.js";
import type { GitExec } from "../lib/git/exec.js";
import {
  runWithSpinner, isHandledError,
  requireArcProjectRoot, resolveUserIdentity,
  ARC_PROJECT_ROOT_ERROR,
} from "./shared.js";

/** CLI options for `arc user reconcile-references`. */
export interface UserReconcileReferencesOptions {
  apply?: boolean;
  json?: boolean;
}

/** Inspect or apply protection-aware identity-global user-reference repairs. */
export async function handleUserReconcileReferences(
  opts: UserReconcileReferencesOptions,
  context?: InteractionContext,
  selectedStore?: Store,
): Promise<void> {
  const cwd = requireArcProjectRoot();
  if (!cwd) return;
  const identity = SlugSchema.parse(await resolveUserIdentity(createGitExec()));
  const io = createUserIOContext(context?.subprocess);
  const exec: GitExec = (cmd, args, options) => io.exec(cmd, args, { ...options, cwd });
  const store = selectedStore ?? openDefaultStore(cwd, exec);
  if (store.capabilities.stateOffBranch) {
    const current = await resolveReconcileCurrentWorkUnit(cwd, exec, store);
    const result = await runStoreUserReferenceReconcileCommand({ cwd, identity, exec, store, workUnit: current.workUnit, apply: opts.apply === true });
    emitUserReferenceResult(opts, result, current.warning);
    if (result.status === "refused" || result.authority.status !== "ready") process.exitCode = 1;
    return;
  }
  const transitionExec = createRawGitExec(cwd);
  const [{ settings }, surfaces, current] = await Promise.all([
    readConfigSettings(cwd),
    resolvePersonalPaths({ cwd, identity, exec }),
    resolveReconcileCurrentWorkUnit(cwd, exec, store),
  ]);
  const authority = await materializeUserReferenceAuthority({
    store,
    exec,
    protection: settings["branch.protection"] === "full" ? "full" : "partial",
    baseBranch: settings["branch.base"],
    enumerateAt: (ref) => enumerateGitTransitionRecords(transitionExec, ref),
  });
  if (authority.status !== "ready") {
    emitUserReferenceResult(opts, { status: authority.status, authority, plan: null }, current.warning);
    process.exitCode = 1;
    return;
  }
  const result = await runLegacyStoreUserReferenceReconcile({ cwd, identity, exec, store, paths: surfaces,
    workUnit: current.workUnit, transitions: authority.transitions, apply: opts.apply === true });
  emitUserReferenceResult(opts, { status: result.status, authority, plan: result.plan,
    ...(result.status === "refused" ? { refusal: result.refusal } : {}),
  }, current.warning);
  if (result.status === "refused") process.exitCode = 1;
}

function emitUserReferenceResult(
  opts: UserReconcileReferencesOptions,
  result: {
    status: string;
    authority: UserReferenceEvidenceAuthorityResult;
    plan: ReturnType<typeof planUserReferenceReconcile> | null;
    refusal?: StoreRefusal;
  },
  warning?: string,
): void {
  const envelope = {
    schemaVersion: 1,
    ...result,
    recommendedCommand: result.status === "pending" && result.plan !== null && hasUserReferenceRepairs(result.plan)
      ? ["arc", "user", "reconcile-references", "--apply", "--json"]
      : null,
  };
  if (opts.json === true) {
    process.stdout.write(`${JSON.stringify(envelope)}\n`);
    return;
  }
  if (warning !== undefined) p.log.warn(warning);
  if (result.authority.status !== "ready") {
    p.log.warn(result.authority.status === "unavailable" && result.authority.remoteEvidence === "not-applicable" && result.authority.reason === "state-unavailable"
      ? `${result.authority.condition} ${result.authority.remedy.text}` : `User-reference authority is ${result.authority.status} at \`${result.authority.ref}\`.`);
    return;
  }
  if (result.refusal !== undefined) {
    p.log.error(`${result.refusal.condition} ${result.refusal.remedy.text}`);
    return;
  }
  p.log.info(
    `${result.status}: ${result.plan?.edits.length ?? 0} managed edit(s), `
    + `${(result.plan?.advisories.length ?? 0) + (result.plan?.scratch?.advisories.length ?? 0)} advisory finding(s).`,
  );
}

// --- Add ---

/** Validated input for creating an identity workspace. */
export const UserAddInputSchema = z.object({ identity: SlugSchema }).strict();

/** Set up the named identity's inbox and working memory. */
export async function handleUserAdd(
  rawIdentity: string,
  context?: InteractionContext,
): Promise<void> {
  p.intro("arc user add");

  const normalizedIdentity = normalizeCommandIdentity(rawIdentity);
  const parsed = UserAddInputSchema.safeParse({ identity: normalizedIdentity });
  if (!parsed.success) {
    p.log.error("Invalid identity — must contain at least one alphanumeric character.");
    process.exitCode = 1;
    return;
  }
  const identity = parsed.data.identity;
  if (identity !== rawIdentity) {
    p.log.info(`Identity normalized to: ${identity}`);
  }

  const cwd = requireArcProjectRoot();
  if (!cwd) return;
  const io = createUserIOContext(context?.subprocess);

  // The handler holds the spinner so the identity question can clear it before asking.
  const spinner = p.spinner();
  const progress = { spinner, label: `Preparing personal records for ${identity}...` };
  spinner.start(progress.label);
  try {
    await runUserAdd({ cwd, io, identity, internalTemplateDir: getInternalTemplatePath(),
      confirmIdentityInUse: confirmPersonalIdentity(userAddIdentityInUsePromptSite, context, undefined, progress) });
    spinner.stop(`Inbox and working memory are ready for ${identity}.`);
  } catch (err) {
    spinner.stop("Failed.");
    if (isHandledError(err)) return;
    throw err;
  }

  p.outro("Done.");
}

export { handleUserInboxList, type UserInboxListCommandOptions } from "./user-inbox-list.js";

/** Remove a personal inbox entry by ID and version on the ref store. */
export async function handleUserInboxRemove(
  opts: UserInboxRemoveOptions,
  context?: InteractionContext,
  ports: InboxHandlerPorts = {},
): Promise<void> {
  await handleStoreInboxRemove(opts, context, ports);
}

// --- Save ---

export async function handleUserSave(): Promise<void> {
  p.intro("arc user save");
  const output = createSyncOutput(false);

  let identity: string;
  try {
    identity = await resolveUserIdentity(createGitExec());
  } catch (err) {
    if (isHandledError(err)) return;
    throw err;
  }
  const io = createUserIOContext();
  const cwd = requireArcProjectRoot();
  if (!cwd) return;

  try {
    const currentWuName = await resolveCurrentWuName(cwd, io.exec);
    const result = await runWithSpinner(
      output,
      "Saving user directory...",
      () => runUserSave({ cwd, io, identity, currentWuName }),
      "Save complete.",
    );
    p.note(buildSaveSummary(result), "Saved");

    if (hasSaveWarnings(result)) {
      p.log.warn("Save completed with warnings (see details above).");
    }
  } catch (err) {
    if (isHandledError(err)) return;
    throw err;
  }

  p.outro("Done.");
}

/** Registry contributions owned by schema-bearing user commands. */
export const userCommandInputRegistrations = [
  { commandPath: "user add", schema: UserAddInputSchema, schemaFields: { "operand.identity": "identity" } },
  {
    commandPath: "user inbox-remove",
    schema: UserInboxRemoveInputSchema,
    schemaFields: {
      "option.id": "id",
      "option.expected-version": "expectedVersion",
    },
  },
] as const satisfies readonly CommandInputRegistration[];

/** Command-owned policy that syntax cannot express for user-state acquisition. */
export const userCommandInputPolicyDeclarations = [{
  commandPath: "user add", aliases: [], sites: [userAddIdentityInUsePromptSite],
}, {
  commandPath: "user reconcile-references",
  aliases: [],
  sites: [declareCliOptionSite("json", {
    acquisition: "machine-mode", schemaOwnership: "none", cancellation: "not-applicable",
    automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
    mutationBoundary: "output selection", subprocess: "none",
  })],
}, {
  commandPath: "user status",
  aliases: [],
  sites: (["json", "session-init"] as const).map((option) => declareCliOptionSite(option, {
    acquisition: "machine-mode", schemaOwnership: "none", cancellation: "not-applicable",
    automation: { noInput: "same", flags: [`--${option}`], acceptedSyntax: [] },
    mutationBoundary: "output selection", subprocess: "none",
  })),
}] satisfies readonly CommandInputDeclaration[];

// --- Status ---

export interface UserStatusOptions {
  offline?: boolean;
  all?: boolean;
  sessionInit?: boolean;
  verbose?: boolean;
  json?: boolean;
}

export async function handleUserStatus(
  opts: UserStatusOptions,
  context?: InteractionContext,
): Promise<void> {
  const json = Boolean(opts.json);
  const output = createSyncOutput(json);
  output.intro("arc user status");

  let identity: string;
  try {
    identity = await resolveUserIdentity(createGitExec());
  } catch (err) {
    if (err instanceof UserFacingError) {
      emitStatusError(json, output, err.code, err.message, err);
      process.exitCode = 1;
      return;
    }
    if (isHandledError(err)) return;
    throw err;
  }

  const io = createUserIOContext(context?.subprocess);
  const cwd = json ? resolveArcRoot(process.cwd()) : requireArcProjectRoot();
  if (!cwd) {
    if (json) {
      emitStatusError(json, output, "NOT_IN_ARC_PROJECT", ARC_PROJECT_ROOT_ERROR);
      process.exitCode = 1;
    }
    return;
  }

  if (opts.sessionInit) {
    const { settings } = await readConfigSettings(cwd);
    const remoteSyncEnabled = settings["session.remote_sync"] === "enabled";
    const result = await runUserSessionInitStatus({
      cwd,
      io,
      identity,
      remoteSyncEnabled,
    });
    if (json) {
      process.stdout.write(`${JSON.stringify(result)}\n`);
      return;
    }
    output.note(buildUserSessionInitStatusSummary(result), "Session Init");
    output.outro("Done.");
    return;
  }

  const { settings } = await readConfigSettings(cwd);
  const remoteSyncEnabled = settings["session.remote_sync"] === "enabled";
  const result = await runUserStatus({
    cwd,
    io,
    identity,
    offline: opts.offline,
    all: opts.all,
    remoteSyncEnabled,
    verbose: Boolean(opts.verbose),
  });

  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }

  output.note(buildUserStatusSummary(result), "Status");
  output.outro("Done.");
}

/**
 * Surface a status-handler error in the format appropriate for the active
 * mode. Under `--json`, writes a single envelope `{ error: { code, message } }`
 * to stdout — keeps the JSON pipe contract intact (every return path emits an
 * envelope) and avoids contaminating stdout with clack output. In human mode,
 * routes the formatted error through the SyncOutput log sink.
 */
function emitStatusError(
  json: boolean,
  output: SyncOutput,
  code: ArcErrorCode,
  message: string,
  formatSource?: Error,
): void {
  if (json) {
    const envelope = { error: { code, message } };
    process.stdout.write(`${JSON.stringify(envelope)}\n`);
    return;
  }
  output.log.error(formatSource ? formatError(formatSource) : message);
}
