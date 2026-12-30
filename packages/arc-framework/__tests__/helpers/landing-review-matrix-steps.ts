/** find and run the steps a review surface prints, independently from a saved repository */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { criteriaFinding } from "../fixtures/review-report-input.js";
import { cleanCriteriaValues, type LandingDriver, type Printed } from "./landing-driver.js";
import type { Continuation } from "./review-continuation-walk.js";
import { cleanupTempDir } from "../e2e/helpers.js";

const exec = promisify(execFile);
export const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

function isArgv(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(arg => typeof arg === "string")
    && ["arc", "git", "gh"].includes(value[0] as string);
}

const localSupplies = ["evaluatorIdentity", "routingFacts", "launch"].map(key => ({ path: [key], detail: "" }));
const requestStep = (command: string, stdin: unknown): Continuation => ({ argv: ["arc", "review", ...command.split(" "), "-"], stdin });

/** status carries some commands as requests whose verb is given by their action */
export function statusAction(result: Printed): Continuation | undefined {
  if (result.action === undefined) return undefined;
  const action = object(result.action);
  if (isArgv(action.argv)) return action as Continuation;
  switch (result.nextAction) {
    case "review-hosted-request": return requestStep("hosted request", action);
    case "review-hosted-await": return requestStep("hosted await", action);
    case "review-local-resume": return requestStep("local resume", action);
    case "review-singleton-local-prepare":
      return { ...requestStep("local prepare", action.request), supply: localSupplies };
    case "continue-pre-publication": return actionCommand(action);
    default: return undefined;
  }
}

function actionCommand(action: Record<string, unknown>): Continuation | undefined {
  const command = action.resumeCommand ?? action.command;
  if (typeof command !== "string" || !command.startsWith("arc ")) return undefined;
  const stdin = action.request ?? (action.responseSource === undefined ? undefined : { schemaVersion: 1, source: action.responseSource });
  return { argv: command.split(" "), ...(stdin === undefined ? {} : { stdin }) };
}

interface Step {
  path: string;
  command: Continuation;
  waitsForOwner?: boolean;
}

/** collect executable envelopes, including retries, alternatives and commands below payloads */
export function printedSteps(result: Printed): Step[] {
  const steps: Step[] = [];
  function visit(node: unknown, path: string): void {
    if (isArgv(node)) {
      if (path.endsWith("Argv")) steps.push({ path, command: { argv: node } });
      return;
    }
    const fields = object(node);
    if (isArgv(fields.argv)) {
      steps.push({ path, command: fields as Continuation });
      return;
    }
    const request = actionAt(path, fields);
    if (request !== undefined) steps.push({ path, ...request });
    const entries = Array.isArray(node) ? Object.entries(node) as [string, unknown][] : Object.entries(fields);
    for (const [key, value] of entries) visit(value, path === "" ? key : `${path}.${key}`);
  }
  const status = statusAction(result);
  if (status !== undefined && !isArgv(object(result.action).argv)) steps.push({ path: "action", command: status });
  visit(result, "");
  return steps;
}

function actionAt(path: string, fields: Record<string, unknown>): Omit<Step, "path"> | undefined {
  if (path.endsWith(".prePublicationAction")) {
    const command = actionCommand(fields);
    return command === undefined ? undefined : { command };
  }
  if (fields.schemaVersion !== 1) return undefined;
  if (path.endsWith(".hostedAction") && fields.provider !== undefined) {
    return { command: requestStep("hosted request", fields), waitsForOwner: true };
  }
  if (/\b(?:action|awaitAction)$/u.test(path) && fields.provider !== undefined && fields.target !== undefined) {
    return { command: requestStep("hosted request", fields) };
  }
  if (/\b(?:action|awaitAction)$/u.test(path) && fields.handle !== undefined) {
    return { command: requestStep("hosted await", fields) };
  }
  if (path.endsWith(".localResumeAction")) return { command: requestStep("local resume", fields) };
  if (path.endsWith(".singletonLocalAction")) {
    return { command: { ...requestStep("local prepare", fields.request), supply: localSupplies } };
  }
  return undefined;
}

/** save the whole repository, its origin and the simulated host so absolute references survive a restore */
export async function snapshot(cwd: string) {
  const directory = await mkdtemp(join(dirname(cwd), "arc-landing-snapshot-"));
  // GNU tar reads a Windows drive letter in an archive path as a remote host, so the path stays relative
  const archive = `../${basename(directory)}/repository.tar`;
  await exec("tar", ["-cf", archive, "."], { cwd });
  return {
    async restore() {
      await cleanupTempDir(cwd);
      await mkdir(cwd);
      await exec("tar", ["-xf", archive], { cwd });
    },
    remove: () => rm(directory, { recursive: true, force: true }),
  };
}

/** compare bytes that can express a durable decision, including local and remote refs and host mutations */
export async function storedState(cwd: string) {
  const hash = createHash("sha256");
  const paths = await readdir(cwd, { recursive: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (paths === null) return "removed";
  const staged = await exec("git", ["ls-files", "--stage"], { cwd });
  hash.update(staged.stdout);
  for (const path of paths.sort()) {
    if (/(?:^|[/\\])(?:objects|logs)(?:[/\\]|$)|(?:^|[/\\])(?:FETCH_HEAD|index)$/u.test(path)) continue;
    const bytes = await readFile(join(cwd, path)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EISDIR") throw error;
      return undefined;
    });
    if (bytes !== undefined) hash.update(path).update("\0").update(bytes).update("\0");
  }
  return hash.digest("hex");
}

/** publication and a merge keep their own ask, so a printed one marks no approval of its own */
const keepsItsAsk = /^arc (?:publish|integrate merge|errand merge)\b/u;

const ownerMember = /^(?:approval\.|reply\.(?:approval|groupIds|postPublicationFixAnswers|conditionalNextPassAuthorization|policyRequest\.ceilingOverride)|judgment\.(?:covers|reason)|ceilingOverride)/u;

export function omittedOwnerValues(result: Printed, step: Step): string[] | undefined {
  const paths = (step.command.supply ?? []).map(({ path }) => path.join("."));
  const owner = paths.filter(path => ownerMember.test(path));
  if (owner.length > 0) return owner;
  if (keepsItsAsk.test(step.command.argv.join(" "))) return undefined;
  if (step.waitsForOwner || step.command.awaits === "owner-decision"
    || /with the Owner's approval|on the Owner's approval/iu.test(step.command.text ?? "")
    || (result.nextAction === "obtain-ceiling-override" && step.path === "continuation")) return [];
  return undefined;
}

export function stepValues(values: (result: Printed) => Promise<Record<string, unknown>>, result: Printed, command: Continuation) {
  const paths = command.supply?.map(({ path }) => path.join(".")) ?? [];
  if (paths.includes("source.record")) {
    return Promise.resolve({ "source.record": { ...cleanCriteriaValues(), report: "The empty case is missing." },
      "source.findings": [criteriaFinding("missing-empty-path", "Cover the empty path.")],
      groups: undefined, localCodeReaderUnavailable: undefined });
  }
  return values({ ...result, continuation: command });
}

/** retain the actual exit and both streams for a refused or malformed printed reply */
export async function runStep(d: LandingDriver, command: Continuation, supplied: Record<string, unknown>, omit: readonly string[] = []) {
  const ran = await d.runPrinted(command, supplied, omit);
  if (ran === undefined) return { exitCode: 0, result: {} };
  try {
    return { exitCode: ran.exitCode, result: object(JSON.parse(ran.stdout)) as Printed };
  } catch {
    return { exitCode: ran.exitCode, result: { stdout: ran.stdout, stderr: ran.stderr } as Printed };
  }
}

export const stepKey = ({ argv, stdin, supply }: Continuation, omit: readonly string[] = []) => JSON.stringify([
  argv.filter(arg => arg !== "--json"), stdin ?? null, (supply ?? []).map(({ path }) => path.join(".")).filter(path => !omit.includes(path)),
]);
