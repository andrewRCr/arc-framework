/** Codex's compaction hooks, run in a local review's root, fall back to a marker and lead the evaluator back to its review. */
import { execFileSync, spawnSync } from "node:child_process";
import { constants } from "node:fs";
import { access, chmod, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

import { cleanupTempDir, runArcNoTty } from "../../e2e/helpers.js";
import { CLI_PATH } from "../../helpers/cli-spawn.js";
import { attestAndExpectReleased, prepareReviewRoot, reviewHookPath, type ReviewRootFixture } from "../../helpers/prepared-local-review.js";
import { timeLimit } from "../../helpers/time-limit.js";

const session = "019f2efb-d813-7900-ae5b-519a9cbaea26";
const arcCommand = `"${process.execPath}" "${CLI_PATH}"`;
const seedArgs = ["status", "--session-init", "--write-compaction-seed", "--json"];
const auditArgs = ["recover", "audit"];

function codex(review: ReviewRootFixture) {
  const runHook = (script: string, hook_event_name: string) => execFileSync(process.execPath, [join(review.checkout, reviewHookPath, script)], {
    cwd: review.checkout,
    input: JSON.stringify({ hook_event_name, session_id: session }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: review.checkout, ARC_HOOK_HARNESS: "codex",
      ARC_HOOK_ARC_COMMAND: arcCommand, ARC_HOOK_STALE_BUILD_COMMAND: "", ARC_DISABLE_UPDATE_CHECKS: "1", FORCE_COLOR: undefined },
  });
  return {
    compact: () => runHook("pre-compact-seed.mjs", "PreCompact"),
    postTool: () => runHook("post-tool-use-recover.mjs", "PostToolUse"),
    prompt: () => runHook("user-prompt-recover.mjs", "UserPromptSubmit"),
    marker: join(review.author, ".arc", "user", ".internal", `codex-compaction-recovery-pending-${session}.json`),
  };
}

async function expectInjectedCommandsRefused(review: ReviewRootFixture, output: string): Promise<string> {
  const { hookSpecificOutput: { additionalContext } } = JSON.parse(output) as { hookSpecificOutput: { additionalContext: string } };
  for (const args of [seedArgs, auditArgs]) {
    expect(additionalContext).toContain(`${arcCommand} ${args.join(" ")}`);
    const result = await runArcNoTty(args, review.checkout);
    expect(result).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^error:.*local review's root/) });
    expect(result.stderr).toMatch(/clear it with the command the recovery text printed, and continue whether or not that succeeds/i);
    expect(result.stderr).not.toContain(review.author);
  }
  const clear = additionalContext.split("\n").find(line => line.includes("clear-codex-recovery-pending.mjs"));
  if (clear === undefined) throw new Error("Expected the injection to print a marker clear command");
  return clear.trim();
}

it.each([false, true])("Codex falls back and injects once with clear script missing = %s", async omitClearScript => {
  const review = await prepareReviewRoot({ omitClearScript });
  try {
    const hooks = codex(review);
    expect(hooks.compact()).toBe("");
    expect(JSON.parse(await readFile(hooks.marker, "utf8"))).toMatchObject({ sessionId: session, fallback: true,
      seedPath: null, reason: expect.stringMatching(/^seed command exited 1: error:.*local review's root/) });
    const clear = await expectInjectedCommandsRefused(review, hooks.postTool());
    const cleared = spawnSync(clear, { cwd: review.checkout, shell: true, encoding: "utf8" });
    if (omitClearScript) {
      expect(cleared.status).toBe(1);
      expect(cleared.stderr).toContain("MODULE_NOT_FOUND");
      await expect(access(hooks.marker)).resolves.toBeUndefined();
    } else {
      expect(cleared.status, cleared.stderr).toBe(0);
      expect(cleared.stdout).toContain("=== ARC post-compaction recovery: COMPLETE ===");
      await expect(access(hooks.marker)).rejects.toMatchObject({ code: "ENOENT" });
    }
    expect(hooks.postTool()).toBe("");
    expect(hooks.prompt()).toBe("");
    if (omitClearScript) {
      expect(hooks.compact()).toBe("");
      expect(hooks.prompt()).toContain("=== ARC post-compaction recovery: PENDING ===");
    }
    await attestAndExpectReleased(review);
  } finally {
    await cleanupTempDir(review.author);
  }
}, timeLimit("derived65685ms"));

it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("Codex stays silent when the primary checkout cannot write a marker", async () => {
  const review = await prepareReviewRoot();
  const hooks = codex(review);
  const markerDirectory = dirname(hooks.marker);
  try {
    await mkdir(markerDirectory, { recursive: true });
    try {
      await chmod(review.author, 0o555);
      await chmod(markerDirectory, 0o555);
      await expect(access(markerDirectory, constants.W_OK)).rejects.toMatchObject({ code: "EACCES" });
      const seed = await runArcNoTty([...seedArgs, "--skip-projection"], review.checkout);
      expect(seed).toMatchObject({ exitCode: 1, stdout: "", stderr: expect.stringMatching(/^error:.*local review's root/) });
      expect(hooks.compact()).toBe("");
      await expect(access(hooks.marker)).rejects.toMatchObject({ code: "ENOENT" });
      expect(hooks.postTool()).toBe("");
      expect(hooks.prompt()).toBe("");
    } finally {
      await Promise.all([chmod(review.author, 0o755), chmod(markerDirectory, 0o755)]);
    }
    await attestAndExpectReleased(review);
  } finally {
    await cleanupTempDir(review.author);
  }
}, timeLimit("derived65685ms"));
