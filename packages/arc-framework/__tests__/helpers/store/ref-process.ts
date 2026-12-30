/** Bounded process lifecycle and validated output for real store writers. */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { onTestFinished } from "vitest";
import { RefProcessJobSchema, RefProcessReportSchema, type RefProcessJob, type RefProcessReport } from "../../fixtures/store/ref-process-protocol.js";
import { timeLimit, type TimeLimit } from "../time-limit.js";
import { TestTimeLimitError } from "../test-time-limit-error.js";

/** start an independent ref writer and expose its readiness and report */
export function startRefWriter(root: string, input: RefProcessJob, timeoutMs: TimeLimit = timeLimit("derived65685ms")) {
  const job = RefProcessJobSchema.parse(input);
  const env = { ...process.env };
  delete env.FORCE_COLOR;
  const child = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("../../fixtures/store/ref-process-writer.ts", import.meta.url)), root, JSON.stringify(job)],
    { stdio: ["pipe", "pipe", "pipe"], env });
  let errors = "", payload: RefProcessReport | undefined;
  let announce: () => void = () => {};
  let failReady: (error: Error) => void = () => {};
  const ready = new Promise<void>((resolve, reject) => { announce = resolve; failReady = reject; });
  // a lifecycle writer has no pause; callers need only its result
  void ready.catch(() => {});
  child.stderr.on("data", (data: Buffer) => { errors += data.toString(); });
  const lines = createInterface({ input: child.stdout });
  const result = new Promise<RefProcessReport>((resolve, reject) => {
    function fail(error: Error): void { failReady(error); reject(error); }
    let exitCode: number | null | undefined;
    function settleExit(code: number | null): void {
      clearTimeout(timeout);
      const error = new Error(`Writer exited ${code}: ${errors}`);
      failReady(error);
      if (code !== 0 || !payload) reject(error); else resolve(payload);
    }
    // stop waiting on the writer and let go of output a descendant could hold open
    function release(): void {
      clearTimeout(timeout);
      child.removeListener("close", settleExit);
      lines.close();
      child.stdout.destroy();
      child.stderr.destroy();
    }
    const timeout = setTimeout(() => {
      if (exitCode !== undefined) settleExit(exitCode);
      else {
        fail(new TestTimeLimitError(`Writer exceeded ${timeoutMs}ms: ${errors}`));
        child.kill();
      }
      release();
    }, timeoutMs);
    let malformed = false;
    // a malformed report settles the writer at once, so no later line, exit or limit can stand in for it
    lines.on("line", (line) => {
      if (malformed) return;
      if (line === "READY") { announce(); return; }
      try { payload = RefProcessReportSchema.parse(JSON.parse(line)); } catch (error) {
        malformed = true;
        fail(new Error(`Writer returned a malformed report: ${errors}${String(error)}`, { cause: error }));
        child.kill();
        release();
      }
    });
    child.on("error", (error) => {
      if (exitCode !== undefined) return;
      clearTimeout(timeout);
      child.removeListener("close", settleExit);
      fail(error);
    });
    child.once("exit", (code) => { exitCode = code; });
    child.once("close", settleExit);
  });
  void result.catch(() => {});
  onTestFinished(() => { if (child.exitCode === null) child.kill(); });
  return { ready, result, resume: () => { child.stdin.end("continue\n"); } };
}
