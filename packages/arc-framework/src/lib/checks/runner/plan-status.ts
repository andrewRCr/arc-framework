/** ask a configured adapter whether one plan's work has stopped using its captured inputs */
import { execa, type ResultPromise } from "execa";
import { z } from "zod";
import { sanitizeGitRepositoryEnvironment } from "../../git/process-executor.js";

const ANSWER_LIMIT_MS = 10_000;
const ANSWER_LIMIT_BYTES = 1024 * 1024;

/** one plan, the adapter command that ran it, and when to stop waiting for its answer */
export interface RunnerPlanQuestion {
  readonly argv: readonly string[];
  readonly planId: string;
  readonly cwd: string;
  readonly signal: AbortSignal;
  readonly timeoutMs?: number;
}

/**
 * run the adapter command with `--inspect` and the plan's ID added
 * @returns true only for a settled answer about this plan with exit zero; an adapter that does not support the
 *   question, fails or answers too late has not said the plan is settled
 */
export async function isRunnerPlanSettled(question: RunnerPlanQuestion): Promise<boolean> {
  const { argv: [executable, ...args], planId, cwd } = question;
  const signal = AbortSignal.any([question.signal, AbortSignal.timeout(question.timeoutMs ?? ANSWER_LIMIT_MS)]);
  if (executable === undefined || signal.aborted) return false;
  // its own process group on POSIX, so dropping the question also ends whatever the adapter started to answer it
  const detached = process.platform !== "win32";
  const subprocess = execa(executable, [...args, "--inspect", planId], { cwd, shell: false, detached,
    env: sanitizeGitRepositoryEnvironment(process.env), extendEnv: false,
    stdin: "ignore", stderr: "ignore", reject: false, maxBuffer: ANSWER_LIMIT_BYTES });
  let giveUp: (answer: undefined) => void = () => undefined;
  const dropped = new Promise<undefined>(resolve => { giveUp = resolve; });
  const drop = () => { endProcess(subprocess, detached); giveUp(undefined); };
  signal.addEventListener("abort", drop, { once: true });
  try {
    const answer = await Promise.race([subprocess, dropped]);
    return answer !== undefined && !answer.failed && isSettledAnswer(answer.stdout, planId);
  } finally {
    // an ended process's number can pass to another program, so nothing may signal it once it has answered
    signal.removeEventListener("abort", drop);
  }
}

function isSettledAnswer(text: unknown, planId: string): boolean {
  if (typeof text !== "string") return false;
  try { return z.object({ planId: z.literal(planId), status: z.literal("settled") }).safeParse(JSON.parse(text)).success; }
  catch { return false; }
}

function endProcess(subprocess: ResultPromise, group: boolean): void {
  try {
    if (group && subprocess.pid !== undefined) process.kill(-subprocess.pid, "SIGKILL");
    else subprocess.kill("SIGKILL");
  } catch { /* it already ended */ }
  // a process outside the group could still hold the pipe, which must not keep this command open
  subprocess.stdout?.destroy();
}
