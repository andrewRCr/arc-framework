import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { median } from "../../../../src/lib/test-cost/normalize.js";
import { execaWithTimeLimit } from "../../execa-with-time-limit.js";
import { timeLimit } from "../../time-limit.js";

export interface RunnerWorkSample {
  readonly gitMs: number;
  readonly nodeMs: number;
}

const refCount = 256;
const input = Array.from({ length: refCount }, (_, index) => {
  const name = String(index).padStart(4, "0");
  const content = `Record ${name}\n${"A fixed fixture payload.\n".repeat(12)}`;
  return `commit refs/heads/sample-${name}\ncommitter Timing Fixture <timing@example.test> 1767225600 +0000\n` +
    `data 6\nsample\nM 100644 inline record.txt\ndata ${Buffer.byteLength(content)}\n${content}\n\n`;
}).join("") + "done\n";

const nodeWork = `
const records = Array.from({ length: 4096 }, (_, id) => ({ id, name: "record-" + id, active: id % 3 === 0 }));
const encoded = JSON.stringify(records);
let count = 0;
for (let i = 0; i < 24; i++) {
  const parsed = JSON.parse(encoded);
  const active = parsed.filter(record => record.active);
  active.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name));
  count += active.length;
}
process.stdout.write(String(count));
`;

async function measureGit(root: string): Promise<number> {
  const git = (args: string[], stdin?: string) => execaWithTimeLimit("git", ["--git-dir=.", ...args], {
    cwd: root, ...(stdin === undefined ? { stdin: "ignore" as const } : { input: stdin }), timeout: timeLimit("derived43790ms"),
  });
  const start = performance.now();
  await git(["init", "--bare", "--object-format=sha1", "--ref-format=files", "--template="]);
  await git(["fast-import", "--quiet"], input);
  const { stdout } = await git(["for-each-ref", "--format=%(refname)", "refs/heads/sample-*"]);
  const elapsed = performance.now() - start;
  if (stdout.split("\n").length !== refCount) throw new Error("Runner measurement imported the wrong number of refs");
  return elapsed;
}

async function measureNode(root: string): Promise<number> {
  const start = performance.now();
  const { stdout } = await execaWithTimeLimit(process.execPath, ["--eval", nodeWork], {
    cwd: root, stdin: "ignore", env: { NODE_OPTIONS: undefined }, timeout: timeLimit("derived43790ms"),
  });
  const elapsed = performance.now() - start;
  if (stdout !== String(1366 * 24)) throw new Error("Runner measurement parsed the wrong number of records");
  return elapsed;
}

/** the steps of a runner measurement, each replaceable to exercise how the measurement fails */
export interface RunnerMeasurementSteps {
  /** measure the fixed work once in a scratch directory */
  readonly measure: (root: string) => Promise<RunnerWorkSample>;
  /** remove a scratch directory */
  readonly remove: (root: string) => Promise<void>;
}

const measurementSteps: RunnerMeasurementSteps = {
  measure: async (root) => ({ gitMs: await measureGit(root), nodeMs: await measureNode(root) }),
  remove: (root) => rm(root, { recursive: true, force: true, maxRetries: 3 }),
};

/** Run fixed Git and Node work in fresh scratch repositories without loading ARC. */
export async function measureProjectionRunner(steps: Partial<RunnerMeasurementSteps> = {}): Promise<readonly RunnerWorkSample[]> {
  const { measure, remove } = { ...measurementSteps, ...steps };
  const samples: RunnerWorkSample[] = [];
  for (let index = 0; index < 3; index++) {
    const root = await mkdtemp(join(tmpdir(), "arc-runner-speed-"));
    let sample: RunnerWorkSample;
    try {
      sample = await measure(root);
    } catch (error) {
      // a launch rejects at its limit before its killed process releases the directory, so a removal that then finds it
      // busy must not take the limit's place
      await remove(root).catch(() => undefined);
      throw error;
    }
    await remove(root);
    samples.push(sample);
  }
  return samples;
}

/** Summarize the complete measurement and retain both sets of samples. */
export function summarizeRunnerWork(before: readonly RunnerWorkSample[] | undefined,
  after: readonly RunnerWorkSample[] | undefined) {
  if (before === undefined || after === undefined) return undefined;
  const totals = [...before, ...after].map(sample => sample.gitMs + sample.nodeMs);
  return { before, after, medianMs: median(totals, "runner workload") };
}
