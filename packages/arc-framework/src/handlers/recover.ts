/**
 * Handlers for `arc recover` recovery-support commands.
 *
 * @module
 */

import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";

import { runRecoverStatus } from "../commands/status.js";
import {
  parseCompactionSeedJson,
  type CompactionSeed,
  type CompactionSeedSchemaError,
} from "../lib/compaction-seed/schema.js";
import {
  parseUncommittedFiles,
} from "../lib/compaction-seed/emitter.js";
import {
  resolveRecoverySeedCheckout,
  resolveRecoverySeedPath,
} from "../lib/compaction-seed/recovery-path.js";
import type { DirtyStateResult } from "../lib/git/dirty-state.js";
import type { GitExec, GitExecInput } from "../lib/git/index.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { declareCliOptionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { readRunSummary } from "../lib/autonomy/read-run-summary.js";
import { createUserIOContext } from "../lib/io-context.js";
import { measureLoadSetEntries, summarizeLoadSetSize } from "../lib/load-set/size.js";
import type { LoadSetEntry } from "../lib/load-set/types.js";
import { resolveRecoveryWorkingMemoryPath } from "../lib/recover/working-memory-path.js";
import { SlugSchema } from "../lib/kernel/index.js";
import {
  auditRecoveryState,
  type RecoveryAuditStopReason,
  type RecoveryAuditVerdict,
} from "../lib/recover/audit.js";
import { resolveCommittedProgress } from "../lib/recover/committed-progress.js";
import { resolveRecoveryStateBasis } from "../lib/recover/state-basis.js";
import { resolveRecoveryTaskListEvidence } from "../lib/recover/task-list-evidence.js";
import { createStore } from "../lib/store/create.js";
import { createDefaultStorePorts } from "../lib/store/default-ports.js";
import type { Store } from "../lib/store/contract.js";
import type { StoreSyncPort } from "../lib/store/operational-sync.js";
import { renderRecoverAuditPage } from "../lib/recover/page.js";
import {
  assertRecoverAuditReport,
  narrowRecoverAuditReport,
  type RecoverAuditReport,
} from "../lib/recover/report.js";
import { readIdentityPointers } from "./identity-pointers.js";
import { createRecoverStatusProbes } from "./recover-probes.js";
import { requireArcProjectRoot } from "./shared.js";

export interface RecoverAuditOptions {
  json?: boolean;
  seedPath?: string;
  roster?: boolean;
}

/** Syntax-owned input for recovery-audit locus selection. */
export const RecoverAuditCommandInputSchema = z.strictObject({
  seedPath: z.string().trim().min(1).optional(),
  roster: z.boolean().optional(),
});

/** Registry contribution owned by recovery audit. */
export const recoverCommandInputRegistration = {
  commandPath: "recover audit",
  schema: RecoverAuditCommandInputSchema,
  schemaFields: { "option.seed-path": "seedPath", "option.roster": "roster" },
} satisfies CommandInputRegistration;

/** Machine-output policy owned by the recovery-audit adapter. */
export const recoverCommandInputPolicyDeclarations = [{
  commandPath: "recover audit", aliases: [], sites: [
    declareCliOptionSite("seed-path", {
      acquisition: "optional", schemaOwnership: "owned", schemaField: "seedPath", cancellation: "not-applicable",
      automation: {
        noInput: "preserve-absent",
        flags: ["--seed-path"],
        acceptedSyntax: ["--seed-path <path>"],
      },
      mutationBoundary: "recovery locus validation", subprocess: "none",
    }),
    declareCliOptionSite("roster", {
      acquisition: "optional", schemaOwnership: "owned", schemaField: "roster", cancellation: "not-applicable",
      automation: { noInput: "preserve-absent", flags: ["--roster"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    }),
    declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "none", cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] },
      mutationBoundary: "output selection", subprocess: "none",
    }),
  ],
}] satisfies readonly CommandInputDeclaration[];

/** Handle `arc recover audit`. */
export async function handleRecoverAudit(opts: RecoverAuditOptions, interaction?: InteractionContext, selected: { store?: Store; sync?: StoreSyncPort } = {}): Promise<void> {
  const io = createUserIOContext(interaction?.subprocess);
  const gitExec = io.exec;
  const invocationCwd = requireArcProjectRoot();
  if (!invocationCwd) return;

  const { identity, role } = await readIdentityPointers(gitExec);
  if (identity === null) {
    writeReport(stopReport({
      seedPath: null,
      reason: {
        kind: "identity-missing",
        message: "No identity resolved from `arc.identity` or Git `user.name`; set one with `git config arc.identity <name>` to resolve the compaction seed path.",
      },
    }), opts);
    return;
  }
  const parsedIdentity = SlugSchema.parse(identity);

  const seedPathResolution = await resolveRecoverySeedPath({
    cwd: invocationCwd,
    identity: parsedIdentity,
    exec: gitExec,
    requestedPath: opts.seedPath,
  });
  if (!seedPathResolution.ok) {
    writeReport(stopReport({
      seedPath: null,
      reason: {
        kind: "seed-locus-unresolved",
        message: seedPathResolution.message,
        detail: seedPathResolution.detail,
      },
    }), opts);
    return;
  }
  const seedPath = seedPathResolution.path;
  let seedContent: string;
  try {
    seedContent = await readFile(seedPath, "utf8");
  } catch (err) {
    writeReport(stopReport({
      seedPath,
      reason: seedReadReason(err),
    }), opts);
    return;
  }

  const parsedSeed = parseCompactionSeedJson(seedContent);
  if (!parsedSeed.ok) {
    writeReport(stopReport({
      seedPath,
      reason: seedParseReason(parsedSeed.error),
    }), opts);
    return;
  }

  const checkoutResolution = await resolveRecoverySeedCheckout({
    seedPath,
    seed: parsedSeed.seed,
    identity: parsedIdentity,
    exec: gitExec,
  });
  if (!checkoutResolution.ok) {
    writeReport(stopReport({
      seedPath,
      reason: {
        kind: "seed-locus-unresolved",
        message: checkoutResolution.message,
        detail: checkoutResolution.detail,
      },
    }), opts);
    return;
  }
  const cwd = checkoutResolution.checkoutPath;
  const recoveryGitExec = bindGitExec(gitExec, cwd);
  const store = selected.store ?? createStore(createDefaultStorePorts({ checkoutRoot: cwd, exec: recoveryGitExec, identity: parsedIdentity }));
  const recoveryGitExecInput = bindGitExecInput(requireGitExecInput(io.execInput), cwd);
  const workingMemoryPath = await resolveRecoveryWorkingMemoryPath({
    cwd,
    identity: parsedIdentity,
    exec: recoveryGitExec,
  });

  let gitStatusOutputP: Promise<string> | undefined;
  const getGitStatusOutput = (): Promise<string> => {
    gitStatusOutputP ??= recoveryGitExec("git", ["status", "--porcelain=v1", "-z"])
      .then(({ stdout }) => stdout);
    return gitStatusOutputP;
  };
  const probes = createRecoverStatusProbes({
    cwd,
    dirty: async () => dirtyStateFromUncommittedFiles(
      parseUncommittedFiles(await getGitStatusOutput()),
    ),
    exec: recoveryGitExec,
    execInput: recoveryGitExecInput,
    store,
    ...(selected.sync === undefined ? {} : { sync: selected.sync }),
  });
  const recover = await runRecoverStatus({
    identity,
    role,
    probes,
    workingMemoryPath,
  });

  let statusOutput: string;
  try {
    statusOutput = await getGitStatusOutput();
  } catch (err) {
    writeReport({
      mode: "recover-audit",
      seedPath,
      seed: seedSummary(parsedSeed.seed),
      recover,
      verdict: stopVerdict({
        kind: "git-status-failed",
        message: errorMessage(err),
      }),
    }, opts);
    return;
  }

  const [freshBranch, freshHead] = await Promise.all([
    readGitValue(recoveryGitExec, ["rev-parse", "--abbrev-ref", "HEAD"]),
    readGitValue(recoveryGitExec, ["rev-parse", "--verify", "HEAD^{commit}"]),
  ]);

  let stateBasis;
  let currentStateVersion;
  try {
    currentStateVersion = store.capabilities.stateOffBranch ? await probes.stateVersion(identity) : null;
    stateBasis = await resolveRecoveryStateBasis({ seed: parsedSeed.seed, recover, store,
      currentStateVersion,
      ...(selected.sync === undefined ? {} : { sync: selected.sync }) });
  } catch (error) {
    writeReport({ mode: "recover-audit", seedPath, seed: seedSummary(parsedSeed.seed), recover,
      verdict: stopVerdict({ kind: "integration-correction-unresolved", message: errorMessage(error) }) }, opts);
    return;
  }
  const verdict = await auditRecoveryState({
    seed: stateBasis.seed,
    recover,
    freshUncommittedFiles: parseUncommittedFiles(statusOutput),
    freshBranch,
    freshHead,
    freshRepoRoot: cwd,
    resolveCommittedProgress: (seedHead, currentHead) => resolveCommittedProgress({
      exec: recoveryGitExec,
      cwd,
      seedHead,
      currentHead,
    }),
    resolveTaskListEvidence: (taskListPath) => resolveRecoveryTaskListEvidence({
      cwd,
      recover,
      exec: recoveryGitExec,
      seedHead: parsedSeed.seed.head,
      taskListPath,
      store,
      stateVersion: stateBasis.seed.stateVersion,
      currentStateVersion,
      ...(selected.sync === undefined ? {} : { sync: selected.sync }),
    }),
  });
  // a run is news to the session and no part of what the audit compares, so it is read once the verdict lets work resume
  const autonomy = verdict.ready ? await readRunSummary({ store, checkoutRoot: cwd, exec: recoveryGitExec, identity }) : null;
  writeReport({
    mode: "recover-audit",
    seedPath,
    seed: seedSummary(parsedSeed.seed),
    recover,
    verdict,
    ...(store.capabilities.stateOffBranch ? { stateBasis: { rebuilt: stateBasis.rebuilt, stateVersion: stateBasis.seed.stateVersion } } : {}),
    ...(recover.loadSet.ok ? { loadSetSize: await measureRecoveryLoadSet(recover.loadSet.value.entries, cwd) } : {}),
    ...(autonomy === null ? {} : { autonomy }),
  }, opts);
}

// Each entry's whole file, measured in the recovery checkout the page sends the session to.
async function measureRecoveryLoadSet(entries: readonly LoadSetEntry[], cwd: string) {
  const measured = await measureLoadSetEntries(entries, async (path) => (await stat(resolve(cwd, path))).size);
  return { ...summarizeLoadSetSize(measured), entries: measured };
}

function requireGitExecInput(execInput: GitExecInput | undefined): GitExecInput {
  if (execInput === undefined) {
    throw new Error("Recovery audit requires stdin-capable Git I/O.");
  }
  return execInput;
}

function bindGitExec(exec: GitExec, cwd: string): GitExec {
  return (command, args, options) => exec(command, args, {
    ...options,
    cwd: options?.cwd ?? cwd,
  });
}

function bindGitExecInput(execInput: GitExecInput, cwd: string): GitExecInput {
  return (args, input, options) => execInput(args, input, {
    ...options,
    cwd: options?.cwd ?? cwd,
  });
}

async function readGitValue(gitExec: GitExec, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await gitExec("git", args);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

function dirtyStateFromUncommittedFiles(files: readonly string[]): DirtyStateResult {
  return {
    state: files.length === 0 ? "clean" : "dirty",
    fileCount: files.length,
  };
}

function writeReport(report: Omit<RecoverAuditReport, "recover"> & {
  recover: Awaited<ReturnType<typeof runRecoverStatus>> | null;
}, opts: RecoverAuditOptions): void {
  assertRecoverAuditReport(report);
  const roster = opts.roster === true;
  process.stdout.write(opts.json === true
    ? `${JSON.stringify(narrowRecoverAuditReport(report, { roster }))}\n`
    : renderRecoverAuditPage(report, { seedPath: opts.seedPath, roster }));
}

function stopReport(input: {
  seedPath: string | null;
  reason: RecoveryAuditStopReason;
}): RecoverAuditReport & { recover: null } {
  return {
    mode: "recover-audit",
    seedPath: input.seedPath,
    seed: null,
    recover: null,
    verdict: stopVerdict(input.reason),
  };
}

function stopVerdict(reason: RecoveryAuditStopReason): RecoveryAuditVerdict {
  return {
    status: "stop",
    ready: false,
    stopReasons: [reason],
    explainedDrift: [],
    loadSetAudit: null,
    locus: null,
    locusHint: null,
    dirtyFiles: {
      expected: [],
      actual: [],
      pathSetMatch: false,
      dirtyStateConsistent: null,
      match: false,
      explainedByCommittedProgress: false,
    },
    taskCursor: null,
  };
}

function seedReadReason(err: unknown): RecoveryAuditStopReason {
  return {
    kind: isNotFoundError(err) ? "seed-missing" : "seed-unreadable",
    message: errorMessage(err),
    detail: err,
  };
}

function seedParseReason(error: CompactionSeedSchemaError): RecoveryAuditStopReason {
  return {
    kind: "seed-invalid",
    message: error.message,
    detail: error,
  };
}

function seedSummary(
  seed: CompactionSeed,
): RecoverAuditReport["seed"] {
  return {
    schemaVersion: seed.schemaVersion,
    emittedAt: seed.emittedAt,
    head: seed.head,
    stateVersion: seed.stateVersion,
    branch: seed.branch,
    sessionType: seed.sessionType,
    locus: seed.locus,
  };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isNotFoundError(err: unknown): boolean {
  return typeof err === "object"
    && err !== null
    && "code" in err
    && (err as { code?: unknown }).code === "ENOENT";
}
