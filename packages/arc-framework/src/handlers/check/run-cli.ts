/** Commander and process boundary for declared check requests. */
import { z } from "zod";
import { runCheckProcess } from "../../lib/checks/process.js";
import { access, readFile } from "node:fs/promises";
import { detectHookManager } from "../../lib/hook-manager.js";
import { resolve } from "node:path";
import { PUSH_GATE_ID_VARIABLE, type GitExec } from "../../lib/git/exec.js";
import { normalizeGitRejection } from "../../lib/git/process-error.js";
import { availableParallelism } from "node:os";
import { atomicCreateFile, atomicWriteFile } from "../../lib/fs.js";
import { createCheckReportStore } from "../../lib/checks/reports.js";
import { checkRecordDirectory, createCheckPassStore } from "../../lib/checks/record.js";
import { CheckDeclarationSchema } from "../../lib/checks/declaration.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { readTypedProjectFile } from "../../lib/config/typed-file-reader.js";
import { createGitExec } from "../../lib/io-context.js";
import { readProjectedSelection, type ProjectedSelectionReader } from "../../lib/checks/projected-selection.js";
import { createExecaGitExecInput, createExecaRawGitExec } from "../../lib/git/process-executor.js";
import type { InteractionContext } from "../../lib/command-input/interaction-context.js";
import { declaredChecksExitCode, runDeclaredRequest, type DeclaredCheckResult, type RunDeclaredChecksResult } from "./run.js";
import { isCheckHookForm, type CheckForm, type CheckRequest } from "../../lib/checks/request.js";
import { classifyPushRef, readPushEvent, type PushEvent } from "../../lib/checks/push.js";
import { isPushGateId, writePushGateRefusal, type PushGateRefusal } from "../../lib/checks/push-gate-record.js";
import { checkVerification } from "./report.js";
import { renderDeclaredChecks, renderNonPassingCheck } from "./run-output.js";
import { readMachineCheckRunner } from "../../lib/checks/runner/machine-config.js";
import { createCheckRunnerRequestControl, type CheckRunnerRequestControl } from "../../lib/checks/runner/request-control.js";
import { retainedRunnerRemedy } from "./runner-recovery.js";
import { newHeadElapsed } from "./new-head-measure.js";

import { CheckIncrementInputSchema, CheckPreCommitInputSchema, CheckPrePushInputSchema, CheckGateInputSchema, CheckRunInputSchema,
  CheckSegmentInputSchema, CheckNewHeadInputSchema, type CheckScopeOptions, type CheckIncrementOptions } from "./request-input.js";
export type { CheckIncrementOptions, CheckScopeOptions } from "./request-input.js";

/** Narrow provider substitution retaining the command's real repository and process boundaries. */
export interface CheckHandlerDependencies { readProjectedSelection: ProjectedSelectionReader }

/**
 * Execute an increment request through real repository I/O.
 * @param options - Commander output options
 * @param interaction - Invocation-bound process policy
 * @returns Resolves after writing output and assigning process exit state
 */
export async function handleCheckIncrement(options: CheckIncrementOptions, interaction: InteractionContext, overrides: Partial<CheckHandlerDependencies> = {}): Promise<void> {
  return handleDeclaredRequest(options, interaction, { kind: "increment" }, overrides);
}

/**
 * Execute the index-based request through real repository I/O.
 * @param options - Commander output and force options
 * @param interaction - Invocation-bound process policy
 * @returns Resolves after writing output and assigning process exit state
 */
export async function handleCheckPreCommit(options: CheckIncrementOptions, interaction: InteractionContext): Promise<void> {
  return handleDeclaredRequest(options, interaction, { kind: "pre-commit" });
}

/**
 * Execute explicitly named checks through real repository I/O.
 * @param ids - Declared identifiers
 * @param options - Output and reuse options
 * @param interaction - Process interaction policy
 * @returns Resolves after reporting the request
 */
export async function handleCheckRun(ids: string[], options: CheckScopeOptions, interaction: InteractionContext, overrides: Partial<CheckHandlerDependencies> = {}): Promise<void> {
  return handleDeclaredRequest(options, interaction, { kind: "run", ids }, overrides);
}

/**
 * Execute a named gate through real repository I/O.
 * @param gate - Requested gate name
 * @param options - Scope, output, and reuse options
 * @param interaction - Invocation process policy
 * @returns Resolves after reporting the request
 */
export async function handleCheckGate(gate: string, options: CheckScopeOptions, interaction: InteractionContext): Promise<void> {
  const parsed = z.enum(["commit", "push", "merge"]).safeParse(gate);
  if (!parsed.success) {
    report({ kind: "error", exitCode: 2, error: { kind: "usage", code: "input.invalid", message: `Unknown gate ${gate}; use commit, push, or merge and retry.` } }, options.json === true);
    return;
  }
  return handleDeclaredRequest(options, interaction, { kind: "gate", gate: parsed.data });
}

/**
 * Execute the segment preset through repository I/O.
 * @param options - Output and reuse options
 * @param interaction - Invocation process policy
 * @returns Resolves after reporting the request
 */
export async function handleCheckSegment(options: CheckIncrementOptions, interaction: InteractionContext, overrides: Partial<CheckHandlerDependencies> = {}): Promise<void> {
  return handleDeclaredRequest(options, interaction, { kind: "segment" }, overrides);
}

/**
 * Execute the new-head preset from an explicit earlier ref.
 * @param options - Earlier ref and output options
 * @param interaction - Invocation process policy
 * @returns Resolves after reporting the request
 */
export async function handleCheckNewHead(options: CheckIncrementOptions & { from: string }, interaction: InteractionContext): Promise<void> {
  const { from, ...common } = options;
  return handleDeclaredRequest(common, interaction, { kind: "new-head", from });
}

/**
 * Read and execute the push event supplied by Git or its hook manager.
 * @param remote - Positional remote name
 * @param url - Positional remote URL
 * @param options - Hook output and execution options
 * @param interaction - Invocation-bound process policy
 * @returns Resolves after reporting the pushed range
 */
export async function handleCheckPrePush(remote: string, url: string, options: CheckIncrementOptions, interaction: InteractionContext): Promise<void> {
  const control = createCheckRunnerRequestControl();
  let outcome: RunDeclaredChecksResult;
  try {
    const chunks: Buffer[] = [];
    if (!process.stdin.isTTY) for await (const chunk of process.stdin as AsyncIterable<Buffer>) chunks.push(chunk);
    const event = readPushEvent(Buffer.concat(chunks).toString("utf8"), remote, url, process.env);
    outcome = await runPushEvent(event, options, interaction, control);
  } catch (error) {
    outcome = { kind: "error", exitCode: 2, error: { kind: "refused", message: String(error) } };
  }
  outcome = await finishRunnerRequest(control, outcome);
  await recordPushGate(outcome, interaction);
  report(outcome, options.json === true);
}

const HELD_BACK: ReadonlySet<string> = new Set(["failed", "couldn't run", "no evidence"]);

/**
 * Record a refusal for the push that handed the gate its identifier, so the command that ran that push can say why.
 * Nothing reads a record for a push that names no identifier, so none is written; a failed write is reported and never
 * changes the verdict.
 */
async function recordPushGate(outcome: RunDeclaredChecksResult, interaction: InteractionContext): Promise<void> {
  const pushGateId = process.env[PUSH_GATE_ID_VARIABLE];
  if (outcome.exitCode === 0 || !isPushGateId(pushGateId)) return;
  try {
    const git = createGitExec(interaction.subprocess);
    const root = (await git("git", ["rev-parse", "--show-toplevel"], { cwd: process.cwd() })).stdout;
    await writePushGateRefusal(await checkRecordDirectory(git, root), pushGateId, pushGateRefusal(outcome), atomicWriteFile);
  } catch (error) {
    process.stderr.write(`warning: could not record the push gate's refusal: ${String(error)}\n`);
  }
}

function pushGateRefusal(outcome: RunDeclaredChecksResult): PushGateRefusal {
  if (outcome.kind === "error") return { error: outcome.error.message, checks: [] };
  return {
    checks: outcome.result.checks.filter(check => HELD_BACK.has(check.outcome)).map(check => ({
      id: check.id, outcome: check.outcome,
      ...(check.reason === undefined ? {} : { reason: check.reason }),
      ...(check.logPath === undefined ? {} : { logPath: check.logPath }),
      ...(check.remedy === undefined ? {} : { remedy: check.remedy }),
    })),
  };
}

async function runPushEvent(event: PushEvent, options: CheckIncrementOptions, interaction: InteractionContext, control: CheckRunnerRequestControl): Promise<RunDeclaredChecksResult> {
  const checks: Extract<RunDeclaredChecksResult, { kind: "result" }>["result"]["checks"] = [];
  const git = createGitExec(interaction.subprocess);
  const root = (await git("git", ["rev-parse", "--show-toplevel"], { cwd: process.cwd() })).stdout;
  const currentRef = await currentPushRef(git, root);
  const pushRefs = event.refs.map(ref => classifyPushRef(ref, currentRef));
  let last: Extract<RunDeclaredChecksResult, { kind: "result" }>["result"] | undefined;
  for (const [index, ref] of event.refs.entries()) {
    if (pushRefs[index]?.outcome !== "checked") continue;
    const outcome = await runDeclaredCliRequest(options, interaction, { kind: "pre-push", ref: ref.localRef,
      tip: ref.localOid ?? ref.localRef, old: ref.remoteOid, remote: event.remote, url: event.url }, control);
    if (outcome.kind === "error") return { ...outcome, error: { ...outcome.error, message: `${ref.localRef}: ${outcome.error.message}` } };
    last = outcome.result;
    checks.push(...last.checks);
  }
  return { kind: "result", exitCode: declaredChecksExitCode(checks), result: {
    ...(last ?? { status: "completed" }), checks, pushRefs,
    verification: last === undefined ? "Checks: no refs selected." : checkVerification(last.status, checks),
  } };
}

async function currentPushRef(git: GitExec, root: string): Promise<string | null> {
  const args = ["symbolic-ref", "--quiet", "HEAD"];
  try {
    return (await git("git", args, { cwd: root, preserveOutput: true })).stdout.replace(/\r?\n$/u, "");
  } catch (cause) {
    const failure = normalizeGitRejection(cause, { command: "git", args });
    if (failure.kind === "nonzero-exit" && failure.exitCode === 1 && failure.signal === undefined) return null;
    throw new Error("Could not resolve the checkout branch; repair its HEAD and retry git push.", { cause });
  }
}

function scopeRequest(input: CheckScopeOptions): CheckRequest["scope"] {
  if (input.staged) return { kind: "staged" };
  if (input.changed) return { kind: "changed" };
  if (input.all) return { kind: "all" };
  if (input.paths) return { kind: "paths", paths: input.paths };
  if (input.range !== undefined) return { kind: "range", ...(typeof input.range === "string" ? { base: input.range } : {}) };
  return undefined;
}

function parseRequestOptions(options: CheckScopeOptions, form: CheckForm) {
  switch (form.kind) {
    case "gate": return CheckGateInputSchema.safeParse({ ...options, gate: form.gate });
    case "run": return CheckRunInputSchema.safeParse({ ...options, ids: form.ids });
    case "new-head": return CheckNewHeadInputSchema.safeParse({ ...options, from: form.from });
    case "segment": return CheckSegmentInputSchema.safeParse(options);
    case "pre-commit": return CheckPreCommitInputSchema.safeParse(options);
    case "pre-push": return CheckPrePushInputSchema.safeParse({ ...options, remote: form.remote ?? "", url: form.url ?? "" });
    case "increment": return CheckIncrementInputSchema.safeParse(options);
  }
}

async function handleDeclaredRequest(options: CheckScopeOptions, interaction: InteractionContext, form: CheckForm, overrides: Partial<CheckHandlerDependencies> = {}): Promise<void> {
  const startedAt = performance.now();
  const control = createCheckRunnerRequestControl();
  const reported = new Set<DeclaredCheckResult>();
  const onCheckResult = options.json || options.ci || options.dryRun || isCheckHookForm(form)
    ? undefined : (check: DeclaredCheckResult) => {
      const row = renderNonPassingCheck(check);
      if (row === undefined) return;
      process.stdout.write(row);
      reported.add(check);
    };
  const outcome = withNewHeadElapsed(form, options, await finishRunnerRequest(control,
    await runDeclaredCliRequest(options, interaction, form, control, overrides, onCheckResult)), startedAt);
  report(outcome, options.json === true, reported,
    { form: form.kind === "gate" ? `gate-${form.gate}` : form.kind,
      dryRun: options.dryRun === true, scoped: scopeRequest(options) !== undefined });
}

/** a new-head result names the time from the command's entry to its result, taken once the request has finished */
function withNewHeadElapsed(form: CheckForm, options: CheckScopeOptions, outcome: RunDeclaredChecksResult,
  startedAt: number): RunDeclaredChecksResult {
  if (form.kind !== "new-head" || outcome.kind === "error") return outcome;
  const elapsed = newHeadElapsed({ elapsedMs: performance.now() - startedAt, dryRun: options.dryRun === true, result: outcome.result });
  return elapsed === undefined ? outcome : { ...outcome, result: { ...outcome.result, elapsed } };
}

/** Run the ordinary unforced merge gate without emitting a separate command result. */
export async function runMergeGate(cwd: string): Promise<RunDeclaredChecksResult> {
  const control = createCheckRunnerRequestControl();
  const interaction = { subprocess: { terminalPrompts: "forbidden", presenters: "forbidden", ambientStdin: "closed" } } as const;
  const outcome = await runDeclaredCliRequest({}, interaction, { kind: "gate", gate: "merge" }, control, {}, undefined, cwd);
  return finishRunnerRequest(control, outcome);
}

async function finishRunnerRequest(control: CheckRunnerRequestControl, outcome: RunDeclaredChecksResult): Promise<RunDeclaredChecksResult> {
  const retained = await control.finish(outcome.kind === "error");
  return outcome.kind === "error" && retained.length > 0 ? { ...outcome, error: { ...outcome.error,
    message: [outcome.error.message, ...retained.map(retainedRunnerRemedy)].join("\n") } } : outcome;
}

async function runDeclaredCliRequest(options: CheckScopeOptions, interaction: Pick<InteractionContext, "subprocess">, form: CheckForm,
  control: CheckRunnerRequestControl, overrides: Partial<CheckHandlerDependencies> = {},
  onCheckResult?: (check: DeclaredCheckResult) => void, cwd = process.cwd()): Promise<RunDeclaredChecksResult> {
  const parsed = parseRequestOptions(options, form);
  if (!parsed.success) {
    return { kind: "error", exitCode: 2, error: { kind: "usage", code: "input.invalid", message: parsed.error.message } };
  }
  const input = parsed.data;
  const git = createGitExec(interaction.subprocess);
  let outcome: RunDeclaredChecksResult;
  try {
    const root = (await git("git", ["rev-parse", "--show-toplevel"], { cwd })).stdout;
    const inheritedIndex = process.env.GIT_INDEX_FILE;
    const hookSkip = isCheckHookForm(form) ? process.env.ARC_SKIP?.split(",").map(id => id.trim()).filter(Boolean) : undefined;
    const hookFixesFail = form.kind === "pre-commit"
      && (process.env.PRE_COMMIT !== undefined || (await detectHookManager(root, access))?.manager === "lefthook");
    outcome = await runDeclaredRequest(root, {
      platform: process.platform,
      readProjectedSelection: overrides.readProjectedSelection ?? readProjectedSelection,
      rawGit: createExecaRawGitExec(root),
      availableParallelism,
      readRunnerConfiguration: readMachineCheckRunner,
      prepareExecution: control.prepare,
      interrupted: () => control.interrupted,
      onCheckResult,
      git, gitInput: createExecaGitExecInput(undefined, interaction.subprocess),
      passes: createCheckPassStore({ directory: () => checkRecordDirectory(git, root),
        readFile: path => readFile(path, "utf8"), createFile: atomicCreateFile }),
      reports: createCheckReportStore({ directory: () => checkRecordDirectory(git, root),
        readFile: path => readFile(path, "utf8"), writeFile: atomicWriteFile }),
      readDeclaration: repository => readTypedProjectFile(repository, "check-declaration", CheckDeclarationSchema),
      execute: runCheckProcess,
      runtime: (command, cwd, environment) => runCheckProcess(command, cwd, undefined, { rawStdout: true, environment }),
    }, { form, skip: hookSkip, hookFixesFail, baseBranch: (await readConfigSettings(root)).settings["branch.base"], scope: scopeRequest(input), force: input.force, dryRun: input.dryRun, serial: input.serial, ci: "ci" in input && input.ci === true, ...(form.kind === "pre-commit" && inheritedIndex !== undefined ? { indexFile: resolve(root, inheritedIndex) } : {}) });
  } catch (error) {
    outcome = { kind: "error", exitCode: 2, error: { kind: "refused", message: String(error) } };
  }
  return outcome;
}

function report(outcome: RunDeclaredChecksResult, json: boolean, reported?: ReadonlySet<DeclaredCheckResult>,
  request?: Parameters<typeof renderDeclaredChecks>[3]): void {
  const rendered = renderDeclaredChecks(outcome, json, reported, request);
  if (outcome.kind === "error" && !json) process.stderr.write(rendered);
  else process.stdout.write(rendered);
  process.exitCode = outcome.exitCode;
}
