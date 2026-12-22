/** Compare a named-files portability dispatch with its closest eligible main run. */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { KNOWN_FAILURES_FILE } from "../lib/portability-known-failures.js";
import { isMainModule } from "../lib/main-module.mjs";
import { indexReports, reportArtifact, type Platform, type ReportArtifact, type ReportIndex } from "../lib/portability-verdict/reports.js";
import { compareReports, failingCases, type Comparison, type Verdict, type VerdictRow } from "../lib/portability-verdict/verdicts.js";

const usage = "Usage: npm run -s portability:verdict -- <run-id> [--json]";
const dispatchRemedy = "The dispatch predates the per-case report or lost it. Merge main and dispatch again with portability_files.";
const retryRemedy = "Check gh authentication and artifact access, and make sure the checkout has the dispatch commit and main history before retrying.";

const sha = z.string().regex(/^[0-9a-f]{40}$/u);
const apiRun = z.object({
  head_sha: sha,
  head_branch: z.string().nullable(),
  path: z.string(),
  event: z.string(),
  created_at: z.iso.datetime(),
  status: z.string(),
  conclusion: z.string().nullable(),
  run_attempt: z.number().int().positive(),
});
const apiNightly = apiRun.pick({ head_sha: true }).extend({
  id: z.number().int().positive(),
  conclusion: z.string(),
});
const apiArtifact = z.object({ name: z.string(), expired: z.boolean() });
const apiJob = z.object({ name: z.string(), conclusion: z.string().nullable() });

const wholeSuiteJob = apiJob.extend({ started_at: z.string().nullable(), status: z.string() });
const earlierNightly = apiRun.pick({ status: true, conclusion: true, run_attempt: true }).extend({
  id: z.number().int().positive().transform(String),
});
const earlierNightliesResponse = z.object({ workflow_runs: z.array(earlierNightly).max(2) })
  .refine(({ workflow_runs }) => workflow_runs.length === new Set(workflow_runs.map(run => run.id)).size,
    "Duplicate run ID in earlier nightlies");

type Run = z.infer<typeof apiRun>;
type Job = z.infer<typeof apiJob> & { attempt: number };
type Artifact = z.infer<typeof apiArtifact>;
type Nightly = { id: string; head: string; conclusion: string };
type NightlyArchive = ReportArtifact & Pick<Artifact, "expired">;

/** Read GitHub run evidence and Git history from the checkout. */
export interface PortabilityPort {
  run(id: string, timeout?: number): Run;
  jobs(id: string, attempts: number, timeout?: number): readonly Job[];
  artifacts(id: string, timeout?: number): readonly Artifact[];
  download(id: string, artifacts: readonly ReportArtifact[], allowMissingFile?: boolean, timeout?: number): ReadonlyMap<string, string>;
  nightlies(): readonly Nightly[];
  fetchMain(): void;
  mergeBase(head: string): string;
  isAncestor(ancestor: string, head: string): boolean;
  changedFiles(from: string, to: string): readonly string[];
  addedFiles(from: string, to: string): readonly string[];
}

/** read whole-suite evidence with the job state and list needed to check a run */
export interface WholeSuitePort extends PortabilityPort {
  jobs(id: string, attempts: number, timeout?: number): readonly (Job & z.infer<typeof wholeSuiteJob>)[];
  earlierNightlies(createdBefore: string, timeout: number): readonly z.infer<typeof earlierNightly>[];
  knownFailuresAt(sha: string): string | undefined;
  checkoutHead(): string;
}

export interface PortabilityResult {
  rows: VerdictRow[];
  counts: Record<Verdict, number>;
}

type CommandResult = { exitCode: 0; output: string } | { exitCode: 1; error: string };

class DispatchRefusal extends Error {}

function dispatchArtifacts(port: PortabilityPort, id: string, run: Run): { artifacts: ReportArtifact[]; failedJobs: ReportArtifact[] } {
  const artifacts = port.artifacts(id).flatMap(({ name, expired }) => {
    const report = reportArtifact(name, "dispatch");
    if (report === undefined) return [];
    if (expired) throw new DispatchRefusal(`Dispatch ${id} has an expired report (${name}). ${dispatchRemedy}`);
    return [report];
  });
  const failedJobs: ReportArtifact[] = [];
  for (const job of port.jobs(id, run.run_attempt)) {
    const match = /^Portability targeted \((windows-latest|macos-latest), (\d+)\)$/u.exec(job.name);
    if (!match || (job.conclusion !== "failure" && job.conclusion !== "timed_out")) continue;
    const platform = match[1] === "windows-latest" ? "Windows" : "macOS";
    const report = artifacts.find(item => item.os === platform && item.shard === match[2] && item.attempt === job.attempt);
    if (report === undefined) {
      throw new DispatchRefusal(`Dispatch ${id} has no report for ${job.name}, attempt ${job.attempt}. ${dispatchRemedy}`);
    }
    failedJobs.push(report);
  }
  if (artifacts.length === 0) throw new DispatchRefusal(`Dispatch ${id} has no named-files reports. ${dispatchRemedy}`);
  return { artifacts, failedJobs };
}

function readDispatch(port: PortabilityPort, id: string, artifacts: readonly ReportArtifact[]): ReportIndex {
  try {
    return indexReports(artifacts, port.download(id, artifacts));
  } catch (error) {
    throw new Error(`Cannot read dispatch ${id} reports. ${errorMessage(error)} ${dispatchRemedy}`, { cause: error });
  }
}

function missingLatestShardReports(
  archives: readonly NightlyArchive[], downloaded: ReadonlyMap<string, string>,
): ReadonlyMap<Platform, string> {
  // a failed-job rerun reruns only some shards, so each shard's own last attempt is the one that holds its report
  const latestAttempts = new Map<string, number>();
  const key = (os: Platform, shard: string) => JSON.stringify([os, shard]);
  for (const { os, shard, attempt } of archives) {
    if (shard !== "timing") latestAttempts.set(key(os, shard), Math.max(latestAttempts.get(key(os, shard)) ?? 0, attempt));
  }
  const missing = new Map<Platform, string>();
  for (const { os, shard, attempt, expired, name } of archives) {
    if (shard !== "timing" && attempt === latestAttempts.get(key(os, shard)) && !expired && !downloaded.has(name)) {
      missing.set(os, name);
    }
  }
  return missing;
}

function readNightly(
  port: PortabilityPort, run: Nightly, mergeBase: string, branch: ReportIndex,
): NonNullable<Comparison["nightly"]> {
  const platforms = new Set([
    ...failingCases(branch).map(test => test.os),
    ...[...branch.fileFailures.values()].map(file => file.os),
  ]);
  const archives = run.conclusion === "cancelled" || platforms.size === 0 ? [] : port.artifacts(run.id).flatMap(({ name, expired }) => {
    const artifact = reportArtifact(name, "nightly");
    return artifact !== undefined && platforms.has(artifact.os) ? [{ ...artifact, expired }] : [];
  });
  const available = archives.filter(archive => !archive.expired);
  const downloaded = available.length === 0 ? new Map<string, string>() : port.download(run.id, available, true);
  return {
    id: run.id,
    conclusion: run.conclusion,
    reports: indexReports(available.filter(({ name }) => downloaded.has(name)), downloaded),
    missingShardReports: missingLatestShardReports(archives, downloaded),
    ...(run.head === mergeBase ? {} : { changesSinceNightly: port.changedFiles(run.head, mergeBase) }),
  };
}

/** Collect the dispatch and nearest ancestral baseline and attribute each reported failure. */
export function portabilityVerdict(id: string, port: PortabilityPort): PortabilityResult {
  const run = port.run(id);
  if (run.path !== ".github/workflows/ci.yml" || run.event !== "workflow_dispatch") {
    throw new DispatchRefusal(`Run ${id} is not a dispatch of ci.yml. Pass the run ID of a ci.yml dispatch made with portability_files.`);
  }
  if (run.status !== "completed") throw new DispatchRefusal(`Dispatch ${id} is ${run.status}. Wait for it to complete and retry.`);
  const { artifacts: branchArtifacts, failedJobs } = dispatchArtifacts(port, id, run);
  const branch = readDispatch(port, id, branchArtifacts);
  port.fetchMain();
  const mergeBase = port.mergeBase(run.head_sha);
  const selected = port.nightlies().find(nightly => port.isAncestor(nightly.head, run.head_sha));
  const rows = compareReports({
    branchRunId: id,
    branch,
    branchArtifacts,
    failedJobs,
    addedFiles: new Set(port.addedFiles(mergeBase, run.head_sha)),
    ...(selected === undefined ? {} : { nightly: readNightly(port, selected, mergeBase, branch) }),
  });
  const counts = { "branch's": 0, "pre-existing": 0, unattributed: 0 };
  for (const row of rows) counts[row.verdict]++;
  return { rows, counts };
}

function escapeLine(value: string): string {
  return value.replaceAll("\r", "\\r").replaceAll("\n", "\\n").replaceAll("\t", "\\t");
}

function formatRow(row: VerdictRow): string {
  const fields = [row.verdict, row.os, row.file, row.fullName ?? "(file-level failure)", row.reason, `dispatch ${row.branchRunId}`];
  if (row.nightlyRunId !== undefined) fields.push(`main ${row.nightlyRunId}`);
  if (row.open) fields.push("open");
  if (row.candidate !== undefined) fields.push(`candidate ${row.candidate}`);
  if (row.failures !== undefined) {
    fields.push(`dispatch failure text ${JSON.stringify(row.failures.branch)}`, `main failure text ${JSON.stringify(row.failures.nightly)}`);
  }
  if (row.changedFiles !== undefined) fields.push(`changed files ${JSON.stringify(row.changedFiles)}`);
  return fields.map(escapeLine).join("\t");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Parse CLI arguments and render the verdicts or a diagnostic with a recovery step. */
export function runPortabilityVerdict(args: readonly string[], port: PortabilityPort = checkout): CommandResult {
  const [id, option] = args;
  if (id === undefined || !/^[1-9]\d*$/u.test(id) || args.length > 2 || (option !== undefined && option !== "--json")) {
    return { exitCode: 1, error: usage };
  }
  try {
    const result = portabilityVerdict(id, port);
    if (option === "--json") return { exitCode: 0, output: JSON.stringify(result) };
    const counts = Object.entries(result.counts).map(([verdict, count]) => `${verdict} ${count}`).join("\t");
    return { exitCode: 0, output: [...result.rows.map(formatRow), counts].join("\n") };
  } catch (error) {
    if (error instanceof DispatchRefusal) return { exitCode: 1, error: error.message };
    return { exitCode: 1, error: `${errorMessage(error)}\n${retryRemedy}` };
  }
}

const actions = "repos/{owner}/{repo}/actions";

function command(program: "gh" | "git", args: readonly string[], timeout?: number): string {
  return execFileSync(program, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
    ...(timeout === undefined ? {} : { timeout }) });
}

function ghApi(endpoint: string, flags: readonly string[] = [], timeout?: number): unknown {
  return JSON.parse(command("gh", ["api", `${actions}/${endpoint}`, ...flags], timeout)) as unknown;
}

function listPages<T>(endpoint: string, key: string, schema: z.ZodType<T>, timeout?: number): T[] {
  const pages = z.array(z.object({ [key]: z.array(schema) })).parse(ghApi(endpoint, ["--paginate", "--slurp"], timeout));
  return pages.flatMap(page => page[key] ?? []);
}

function listEarlierNightlies(createdBefore: string, timeout: number): z.infer<typeof earlierNightly>[] {
  const created = encodeURIComponent(`<${createdBefore}`);
  const endpoint = `workflows/full-portability.yml/runs?branch=main&event=schedule&created=${created}&per_page=2`;
  return earlierNightliesResponse.parse(ghApi(endpoint, [], timeout)).workflow_runs;
}

function readArchiveFile(path: string, allowMissingFile: boolean): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (allowMissingFile && error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function downloadReports(id: string, artifacts: readonly ReportArtifact[], allowMissingFile = false,
  timeout?: number): ReadonlyMap<string, string> {
  const directory = mkdtempSync(join(tmpdir(), "portability-verdict-"));
  try {
    const names = artifacts.flatMap(({ name }) => ["--name", name]);
    command("gh", ["run", "download", id, "--dir", directory, ...names], timeout);
    return new Map(artifacts.flatMap(({ name, fileName }) => {
      const path = artifacts.length === 1 ? join(directory, fileName) : join(directory, name, fileName);
      const content = readArchiveFile(path, allowMissingFile);
      return content === undefined ? [] : [[name, content] as const];
    }));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function isAncestor(ancestor: string, head: string): boolean {
  try {
    command("git", ["merge-base", "--is-ancestor", ancestor, head]);
    return true;
  } catch (error) {
    if (error instanceof Error && "status" in error && error.status === 1) return false;
    throw error;
  }
}

function diffNames(from: string, to: string, flags: readonly string[]): string[] {
  return command("git", ["diff", "--name-only", "-z", ...flags, from, to, "--"]).split("\0").filter(Boolean);
}

function knownFailuresAt(commit: string): string | undefined {
  try {
    command("git", ["rev-parse", "--verify", "--quiet", `${commit}^{commit}`]);
  } catch (error) {
    if (!(error instanceof Error && "status" in error && error.status === 1)) throw error;
    command("git", ["fetch", "--no-tags", "origin", commit]);
  }
  const path = `packages/arc-framework/${KNOWN_FAILURES_FILE}`;
  if (command("git", ["ls-tree", commit, "--", path]) === "") return undefined;
  return command("git", ["show", `${commit}:${path}`]);
}

/** the shared GitHub and Git implementation used by both portability commands */
export const checkout: WholeSuitePort = {
  run: (id, timeout) => apiRun.parse(ghApi(`runs/${id}`, [], timeout)),
  jobs: (id, attempts, timeout) => Array.from({ length: attempts }, (_, index) => {
    const attempt = index + 1;
    return listPages(`runs/${id}/attempts/${attempt}/jobs?per_page=100`, "jobs", wholeSuiteJob, timeout)
      .map(job => ({ ...job, attempt }));
  }).flat(),
  artifacts: (id, timeout) => listPages(`runs/${id}/artifacts?per_page=100`, "artifacts", apiArtifact, timeout),
  earlierNightlies: listEarlierNightlies,
  download: downloadReports,
  knownFailuresAt,
  checkoutHead: () => sha.parse(command("git", ["rev-parse", "HEAD"]).trim()),
  nightlies: () => listPages("workflows/full-portability.yml/runs?branch=main&status=completed&per_page=100", "workflow_runs", apiNightly)
    .map(run => ({ id: String(run.id), head: run.head_sha, conclusion: run.conclusion })),
  fetchMain: () => { command("git", ["fetch", "origin", "+refs/heads/main:refs/remotes/origin/main"]); },
  mergeBase: head => command("git", ["merge-base", head, "origin/main"]).trim(),
  isAncestor,
  changedFiles: (from, to) => diffNames(from, to, ["--no-renames"]),
  addedFiles: (from, to) => diffNames(from, to, ["--diff-filter=A", "--find-renames"]),
};

if (await isMainModule(import.meta, process.argv[1])) {
  const result = runPortabilityVerdict(process.argv.slice(2));
  if (result.exitCode === 0) process.stdout.write(`${result.output}\n`);
  else process.stderr.write(`${result.error}\n`);
  process.exitCode = result.exitCode;
}
