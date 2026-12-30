/** Claude Code's compaction hooks, run in a local review's root, end with the evaluator told to continue its review. */
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { cleanupTempDir, runArcNoTty } from "../../e2e/helpers.js";
import { CLI_PATH } from "../../helpers/cli-spawn.js";
import { attestAndExpectReleased, prepareReviewRoot, reviewHookPath } from "../../helpers/prepared-local-review.js";
import { timeLimit } from "../../helpers/time-limit.js";

it("Claude Code injects the audit after the built CLI refuses the boundary seed", async () => {
  const traceDirectory = await mkdtemp(join(tmpdir(), "arc-claude-review-trace-"));
  const review = await prepareReviewRoot();
  try {
    const trace = join(traceDirectory, "git.jsonl");
    await writeFile(trace, "");
    const command = `"${process.execPath}" "${CLI_PATH}"`;
    const payload = { hook_event_name: "SessionStart", source: "compact", session_id: "8775846a-ff57-4f58-ae0d-e378343ffdc9" };
    const hookOutput = execFileSync(process.execPath, [join(review.checkout, reviewHookPath, "session-start-compact.mjs")], {
      cwd: review.checkout,
      input: JSON.stringify(payload),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: review.checkout, ARC_HOOK_ARC_COMMAND: command,
        ARC_DISABLE_UPDATE_CHECKS: "1", GIT_TRACE2_EVENT: trace, FORCE_COLOR: undefined },
    });
    const output = JSON.parse(hookOutput) as { hookSpecificOutput: { additionalContext: string } };
    expect(output.hookSpecificOutput.additionalContext).toContain(`Recovery audit command: ${command} recover audit.`);
    expect(hookOutput).not.toContain(review.author);
    const starts = (await readFile(trace, "utf8")).split("\n").filter(Boolean)
      .map(line => JSON.parse(line) as { event: string; argv?: string[] })
      .filter(event => event.event === "start").map(event => event.argv?.slice(1));
    expect(starts).toEqual([["rev-parse", "--git-common-dir"]]);

    const seed = await runArcNoTty(["status", "--session-init", "--write-compaction-seed", "--json", "--skip-projection"], review.checkout);
    const audit = await runArcNoTty(["recover", "audit"], review.checkout);
    for (const result of [seed, audit]) {
      expect(result).toMatchObject({ stdout: "", exitCode: 1, stderr: expect.stringMatching(/^error:.*local review's root/) });
      expect(result.stderr).toMatch(/continue the review from the instructions you were given/i);
      expect(result.stderr).not.toContain(review.author);
    }
    await attestAndExpectReleased(review);
  } finally {
    await cleanupTempDir(review.author);
    await rm(traceDirectory, { recursive: true, force: true });
  }
}, timeLimit("derived65685ms"));
