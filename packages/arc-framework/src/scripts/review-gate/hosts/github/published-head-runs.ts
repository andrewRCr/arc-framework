/** GitHub Actions runs that verify an exact pull-request head. */
import { z } from "zod";
import { runGhRead, type HostedProcessRunner } from "../../hosted/gh-process.js";
import type { RequiredCheck, RequiredCheckRead, RequiredChecksObservationInput } from "../../checks-await.js";

const Id = z.number().int().positive();
const RunSchema = z.object({
  id: Id,
  workflow_id: Id,
  name: z.string().min(1).nullable(),
  event: z.string(),
  head_sha: z.string(),
  repository: z.object({ id: Id, full_name: z.string() }),
  pull_requests: z.array(z.object({
    number: Id,
    head: z.object({ sha: z.string() }),
    base: z.object({ sha: z.string().optional(), repo: z.object({ id: Id }) }),
  })),
  run_number: Id,
  run_attempt: Id,
  status: z.string(),
  conclusion: z.string().nullable(),
});
type WorkflowRun = z.infer<typeof RunSchema>;

/** the run's own entry for the pull request at the head, which a run of that pull request carries */
function ownEntry(run: WorkflowRun, target: RequiredChecksObservationInput): WorkflowRun["pull_requests"][number] | undefined {
  if (run.event !== "pull_request" || run.head_sha !== target.headSha
    || run.repository.full_name.toLowerCase() !== target.repository.toLowerCase()) return undefined;
  return run.pull_requests.find(pr => pr.number === target.pullRequest && pr.head.sha === target.headSha
    && pr.base.repo.id === run.repository.id);
}

function ownsRun(run: WorkflowRun, target: RequiredChecksObservationInput): boolean {
  return ownEntry(run, target) !== undefined;
}

function latestRuns<K>(runs: readonly WorkflowRun[], key: (run: WorkflowRun) => K): Map<K, WorkflowRun> {
  const latest = new Map<K, WorkflowRun>();
  for (const run of runs) {
    const prior = latest.get(key(run));
    if (prior === undefined || prior.run_number < run.run_number
      || (prior.run_number === run.run_number && prior.run_attempt < run.run_attempt)) {
      latest.set(key(run), run);
    }
  }
  return latest;
}

// runs of one workflow under different triggers run side by side, so only a run of the same trigger replaces another
function workflowTrigger(run: WorkflowRun): string {
  return `${run.workflow_id}:${run.event}`;
}

/** the workflow runs at a pull request's head, as the required rollup and its empty fallback read them */
export interface PublishedHeadRuns {
  /** every run at the head in the repository, by run id */
  byId: Map<number, WorkflowRun>;
  /** the newest run of each workflow and trigger at the head */
  newest: Map<string, WorkflowRun>;
  /** the pull request's own newest run of each workflow, which the empty rollup's fallback reads */
  own: Map<number, WorkflowRun>;
}

/** read the workflow runs at the pull request's head and index the newest of each workflow and trigger */
export async function readPublishedHeadRuns(runner: HostedProcessRunner, target: RequiredChecksObservationInput,
  signal: AbortSignal): Promise<PublishedHeadRuns> {
  const endpoint = `repos/${target.repository}/actions/runs?head_sha=${target.headSha}&per_page=100`;
  const { stdout } = await runGhRead(runner, `GET ${endpoint}`, ["api", "--paginate", "--slurp", endpoint], { signal });
  const pages = z.array(z.object({ workflow_runs: z.array(RunSchema) })).min(1).parse(JSON.parse(stdout) as unknown);
  const runs = pages.flatMap(({ workflow_runs }) => workflow_runs);
  return {
    byId: new Map(runs.map(run => [run.id, run])),
    newest: latestRuns(runs, workflowTrigger),
    own: latestRuns(runs.filter(run => ownsRun(run, target)), run => run.workflow_id),
  };
}

function witnessForRun(target: RequiredChecksObservationInput, run: WorkflowRun): NonNullable<RequiredCheck["witness"]> {
  const baseSha = ownEntry(run, target)?.base.sha;
  return { ...target, event: "pull_request", runId: run.id, workflowId: run.workflow_id, attempt: run.run_attempt,
    ...(baseSha !== undefined && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(baseSha) ? { baseSha } : {}) };
}

/**
 * project the pull request's own newest run of each workflow when the required rollup has no names. no branch requires
 * these, so none says whether it succeeded, and a caller that needs a required check's success never finds it here.
 */
export function projectPublishedHeadRuns(target: RequiredChecksObservationInput, runs: PublishedHeadRuns): RequiredCheck[] {
  return [...runs.own.values()].map(run => ({
    name: run.name ?? `Workflow ${run.workflow_id}`,
    state: run.status !== "completed" ? "pending" : run.conclusion === "success" ? "green" : "failed",
    witness: witnessForRun(target, run),
  }));
}

/** one row the host lists for a check, with the actions run and job it links to */
export interface CheckRow extends RequiredCheck { succeeded: boolean; runId: string | null; jobId: string | null; actionsLink: boolean }

async function readAttemptJobs(runner: HostedProcessRunner, repository: string, run: WorkflowRun,
  signal: AbortSignal): Promise<Set<string>> {
  const endpoint = `repos/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`;
  const { stdout } = await runGhRead(runner, `GET ${endpoint}`, ["api", "--paginate", "--slurp", endpoint], { signal });
  const pages = z.array(z.object({ jobs: z.array(z.object({ id: Id })) })).min(1).parse(JSON.parse(stdout) as unknown);
  return new Set(pages.flatMap(({ jobs }) => jobs.map(({ id }) => String(id))));
}

interface RowContext {
  target: RequiredChecksObservationInput;
  runner: HostedProcessRunner;
  signal: AbortSignal;
  runs(): Promise<PublishedHeadRuns>;
  jobsByRun: Map<number, Promise<Set<string>>>;
}

function newestAttemptJobs(context: RowContext, run: WorkflowRun): Promise<Set<string>> {
  const { runner, target, signal, jobsByRun } = context;
  const jobs = jobsByRun.get(run.id) ?? readAttemptJobs(runner, target.repository, run, signal);
  jobsByRun.set(run.id, jobs);
  return jobs;
}

/** the state a row counts toward its check, or null for a hand dispatch's row or one a newer run or attempt replaced */
async function countRow(row: CheckRow, context: RowContext): Promise<RequiredCheckRead | null> {
  const { name, state, succeeded, runId, jobId, actionsLink } = row;
  // a row whose actions run the head's listing cannot identify holds its check pending rather than count unseen work
  if (runId === null) return actionsLink ? { name, state: "pending" } : { name, state, succeeded };
  const runs = await context.runs();
  const run = runs.byId.get(Number(runId));
  if (run === undefined) return { name, state: "pending" };
  if (run.event === "workflow_dispatch" || runs.newest.get(workflowTrigger(run)) !== run) return null;
  if (run.run_attempt > 1 && (jobId === null || !(await newestAttemptJobs(context, run)).has(jobId))) return null;
  const { target } = context;
  return { name, state, succeeded, ...(ownsRun(run, target) ? { witness: witnessForRun(target, run) } : {}) };
}

/**
 * a check is failed when a counting row failed, pending while one is unfinished or none is left, and green otherwise. a
 * green one succeeded when any counting row did, since the host counts a skipped or neutral row as passed beside it.
 */
function reduceCheck(name: string, counting: readonly RequiredCheckRead[]): RequiredCheckRead {
  const state = counting.some(check => check.state === "failed") ? "failed"
    : counting.length === 0 || counting.some(check => check.state === "pending") ? "pending" : "green";
  // the witness names the pull request's own run only where that run reported the check's state
  const witness = counting.find(check => check.state === state && check.witness !== undefined)?.witness;
  return { name, state, ...(witness === undefined ? {} : { witness }),
    ...(state === "green" ? { succeeded: counting.some(check => check.succeeded === true) } : {}) };
}

/**
 * count each row the host lists for a required check, whatever its trigger, leaving out a hand dispatch's row and a
 * row that a newer run or attempt of the same workflow and trigger replaced
 */
export async function countPublishedRequiredChecks(input: {
  target: RequiredChecksObservationInput;
  rows: readonly CheckRow[];
  runner: HostedProcessRunner;
  signal: AbortSignal;
}): Promise<RequiredCheckRead[]> {
  const { target, rows, runner, signal } = input;
  // the head's runs are read once, and only when a row links to an actions run
  let runs: Promise<PublishedHeadRuns> | undefined;
  const context: RowContext = { target, runner, signal, jobsByRun: new Map(),
    runs: () => runs ??= readPublishedHeadRuns(runner, target, signal) };
  const counted = await Promise.all(rows.map(row => countRow(row, context)));
  return [...new Set(rows.map(({ name }) => name))].map(name => reduceCheck(name,
    counted.filter((check): check is RequiredCheckRead => check !== null && check.name === name)));
}
