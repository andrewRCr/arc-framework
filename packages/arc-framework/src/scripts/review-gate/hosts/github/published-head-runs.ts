/** GitHub Actions runs that verify an exact pull-request head. */
import { z } from "zod";
import { runGhRead, type HostedProcessRunner } from "../../hosted/gh-process.js";
import type { RequiredCheck, RequiredChecksObservationInput } from "../../checks-await.js";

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
    base: z.object({ repo: z.object({ id: Id }) }),
  })),
  run_number: Id,
  run_attempt: Id,
  status: z.string(),
  conclusion: z.string().nullable(),
});
type WorkflowRun = z.infer<typeof RunSchema>;

function ownsRun(run: WorkflowRun, target: RequiredChecksObservationInput): boolean {
  return run.event === "pull_request" && run.head_sha === target.headSha
    && run.repository.full_name.toLowerCase() === target.repository.toLowerCase()
    && run.pull_requests.some(pr => pr.number === target.pullRequest && pr.head.sha === target.headSha
      && pr.base.repo.id === run.repository.id);
}

function latestRuns(runs: readonly WorkflowRun[]): Map<number, WorkflowRun> {
  const latest = new Map<number, WorkflowRun>();
  for (const run of runs) {
    const prior = latest.get(run.workflow_id);
    if (prior === undefined || prior.run_number < run.run_number
      || (prior.run_number === run.run_number && prior.run_attempt < run.run_attempt)) {
      latest.set(run.workflow_id, run);
    }
  }
  return latest;
}

/** Read the pull request's own workflow runs and index the latest run of each workflow. */
export async function readPublishedHeadRuns(runner: HostedProcessRunner, target: RequiredChecksObservationInput,
  signal: AbortSignal): Promise<{ eligible: Map<number, WorkflowRun>; latest: Map<number, WorkflowRun> }> {
  const endpoint = `repos/${target.repository}/actions/runs?head_sha=${target.headSha}&per_page=100`;
  const { stdout } = await runGhRead(runner, `GET ${endpoint}`, ["api", "--paginate", "--slurp", endpoint], { signal });
  const pages = z.array(z.object({ workflow_runs: z.array(RunSchema) })).min(1).parse(JSON.parse(stdout) as unknown);
  const runs = pages.flatMap(({ workflow_runs }) => workflow_runs).filter(run => ownsRun(run, target));
  return { eligible: new Map(runs.map(run => [run.id, run])), latest: latestRuns(runs) };
}

function witnessForRun(target: RequiredChecksObservationInput, run: WorkflowRun): NonNullable<RequiredCheck["witness"]> {
  return { ...target, event: "pull_request", runId: run.id, workflowId: run.workflow_id, attempt: run.run_attempt };
}

/** Project each latest workflow's check when the required rollup has no names. */
export function projectPublishedHeadRuns(target: RequiredChecksObservationInput,
  runs: Awaited<ReturnType<typeof readPublishedHeadRuns>>): RequiredCheck[] {
  return [...runs.latest.values()].map(run => ({
    name: run.name ?? `Workflow ${run.workflow_id}`,
    state: run.status !== "completed" ? "pending" : run.conclusion === "success" ? "green" : "failed",
    witness: witnessForRun(target, run),
  }));
}

interface CheckRow extends RequiredCheck { runId: string | null; jobId: string | null; actionsLink: boolean }

async function readAttemptJobs(runner: HostedProcessRunner, repository: string, run: WorkflowRun,
  signal: AbortSignal): Promise<Set<string>> {
  const endpoint = `repos/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`;
  const { stdout } = await runGhRead(runner, `GET ${endpoint}`, ["api", "--paginate", "--slurp", endpoint], { signal });
  const pages = z.array(z.object({ jobs: z.array(z.object({ id: Id })) })).min(1).parse(JSON.parse(stdout) as unknown);
  return new Set(pages.flatMap(({ jobs }) => jobs.map(({ id }) => String(id))));
}

/** Retain the run identity of a named required check when GitHub links it to the pull request. */
export async function bindPublishedRequiredChecks(input: {
  target: RequiredChecksObservationInput;
  rows: readonly CheckRow[];
  runs: Awaited<ReturnType<typeof readPublishedHeadRuns>>;
  runner: HostedProcessRunner;
  signal: AbortSignal;
}): Promise<RequiredCheck[]> {
  const { target, rows, runs, runner, signal } = input;
  const jobsByRun = new Map<number, Promise<Set<string>>>();
  return Promise.all(rows.map(async ({ name, state, runId, jobId, actionsLink }): Promise<RequiredCheck> => {
    if (runId === null) return { name, state: actionsLink ? "pending" : state };
    const run = runs.eligible.get(Number(runId));
    if (run === undefined || runs.latest.get(run.workflow_id) !== run) return { name, state: "pending" };
    if (run.run_attempt > 1) {
      const jobs = jobsByRun.get(run.id) ?? readAttemptJobs(runner, target.repository, run, signal);
      jobsByRun.set(run.id, jobs);
      if (jobId === null || !(await jobs).has(jobId)) return { name, state: "pending" };
    }
    return { name, state, witness: witnessForRun(target, run) };
  }));
}
