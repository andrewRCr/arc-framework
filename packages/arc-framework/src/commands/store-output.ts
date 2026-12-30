/** Output and dependency binding for explicit ref-store commands. */

import type { MigrateReport, StoreConflictResult, StoreMigrateResult, StoreRemoteResult, StoreRemoteView } from "../lib/store/commands.js";
import type { PersonalVisibilityRequest } from "../lib/store/personal-visibility.js";
import type { RefStorePorts } from "../lib/store/ports.js";
import type { PromptRenderer } from "../lib/command-input/prompter.js";
import { createExecaGitExec } from "../lib/git/process-executor.js";
import { createStoreCommandPorts } from "./store-ports.js";

/** Native command boundaries may be replaced without replacing the store engine. */
export interface StoreCommandDependencies {
  cwd: string;
  ports: RefStorePorts;
  write(text: string): void;
  setExitCode(code: number): void;
  promptRenderer?: PromptRenderer;
  personalVisibilityRequest?: PersonalVisibilityRequest;
}

/** Bind one invocation's checkout and output streams. */
export async function storeCommandDependencies(overrides: Partial<StoreCommandDependencies>): Promise<StoreCommandDependencies> {
  const cwd = overrides.cwd ?? overrides.ports?.checkoutRoot
    ?? (await createExecaGitExec()("git", ["rev-parse", "--show-toplevel"], { cwd: process.cwd() })).stdout.trim();
  return { cwd, ports: overrides.ports ?? createStoreCommandPorts(cwd),
    write: (text) => { process.stdout.write(text); }, setExitCode: (code) => { process.exitCode = code; }, ...overrides };
}

/** Invalid supplied input remains a typed terminal result in every output mode. */
export function invalidStoreCommand(command: "remote" | "migrate", condition: string): Extract<StoreRemoteResult, { status: "refused" }> {
  return { status: "refused", refusal: { code: "request-invalid", class: "terminal", condition,
    remedy: { text: `Use arc store ${command} --help to correct the input, then retry.`, argv: ["arc", "store", command, "--help"] } } };
}

/** Preserve the complete result in machine mode and explain typed stops in terminal output. */
export function renderStoreCommand(result: StoreRemoteResult | StoreMigrateResult | StoreConflictResult, json: boolean,
  io: Pick<StoreCommandDependencies, "write" | "setExitCode">): void {
  if (json) io.write(`${JSON.stringify(result)}\n`);
  else if (result.status === "refused") {
    const refusal = result.refusal.code === "store" ? result.refusal.refusal : result.refusal;
    io.write(`${refusal.code}: ${refusal.condition}\n${refusal.remedy.text}\n`);
    writeReport(io, "report" in result.refusal ? result.refusal.report : undefined);
  } else if (result.status === "confirmation-needed") {
    io.write(`${result.condition}\n${result.remedy.text}\n`);
    writeReport(io, result.report);
  } else if (result.status === "designation-needed") io.write(`Choose a state role for ${result.remote}.\n${result.remedy.text}\n`);
  else if ("remotes" in result.result) {
    writeRemoteView(io, result.result);
  } else io.write(`${JSON.stringify(result.result, null, 2)}\n`);
  io.setExitCode(result.status === "ok" ? 0 : 1);
}

/** A move's report, whether the command finished it and succeeded or then stopped. */
function writeReport(io: Pick<StoreCommandDependencies, "write">, report: MigrateReport | undefined): void {
  if (report) io.write(`${JSON.stringify(report, null, 2)}\n`);
}

function writeRemoteView(io: Pick<StoreCommandDependencies, "write">, view: StoreRemoteView): void {
  io.write(`Layout: ${view.layout}\n`);
  const mismatch = view.pointerMismatch;
  for (const remote of view.remotes) {
    const clause = mismatch?.remote === remote.name && mismatch.repository === remote.repository
      ? `, with tracked backing repository ${mismatch.pointer}` : "";
    io.write(`${remote.name} (${remote.repository}): ${remote.role ?? "undesignated"} ${remote.url}${clause}\n`);
  }
  writeReport(io, view.report);
}
