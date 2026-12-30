import { resolvePackagedInstall } from "../../helpers/init-temp-repo.js";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";


const __dirname = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(__dirname, "../../..");
const hookRoot = resolve(packageRoot, "arc/system/.internal/harness-hooks");
const settingsPath = resolve(hookRoot, "claude-code/compaction-recovery.settings.json");
const seedScriptPath = resolve(hookRoot, "common/pre-compact-seed.mjs");
const compactScriptPath = resolve(hookRoot, "common/session-start-compact.mjs");
// The compaction hook runs the seed command in the project directory: keep it away from this checkout.
const emptyProjectDir = mkdtempSync(join(tmpdir(), "arc-claude-hook-project-"));
afterAll(() => rmSync(emptyProjectDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

interface CommandHook {
  type: "command";
  command: string;
  args?: string[];
  timeout?: number;
}

interface MatcherGroup {
  matcher: string;
  hooks: CommandHook[];
}

interface ClaudeCodeSettingsFragment {
  hooks: {
    PreCompact: MatcherGroup[];
    SessionStart: MatcherGroup[];
  };
}

interface HookOutput {
  suppressOutput?: boolean;
  hookSpecificOutput?: {
    hookEventName?: string;
    additionalContext?: string;
  };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function runHookScript(path: string, env: NodeJS.ProcessEnv = {}): HookOutput {
  return JSON.parse(runHookScriptRaw(path, "", env)) as HookOutput;
}

function runHookScriptRaw(path: string, input: string, env: NodeJS.ProcessEnv = {}): string {
  return execFileSync(process.execPath, [path], {
    encoding: "utf8",
    input,
    env: {
      ...process.env,
      ARC_HOOK_ARC_COMMAND: "arc",
      ARC_HOOK_STALE_BUILD_COMMAND: "",
      ARC_HOOK_SEED_TIMEOUT_MS: "1",
      CLAUDE_PROJECT_DIR: emptyProjectDir,
      ...env,
    },
  });
}

const SESSION_ID = "8775846a-ff57-4f58-ae0d-e378343ffdc9";

function hookStdin(hookEventName: string, agentId?: string): string {
  return `${JSON.stringify({
    hook_event_name: hookEventName,
    session_id: SESSION_ID,
    ...(agentId === undefined ? {} : { agent_id: agentId, agent_type: "general-purpose" }),
  })}\n`;
}

describe("Claude Code compaction recovery hook recipe", () => {
  it("ships every recipe artifact through init-recipe.json", async () => {
    const { installed } = await resolvePackagedInstall();
    const templatePaths = installed.map(({ templatePath }) => templatePath);

    expect(templatePaths).toEqual(expect.arrayContaining([
      "system/.internal/harness-hooks/claude-code/compaction-recovery.settings.json",
      "system/.internal/harness-hooks/common/pre-compact-seed.mjs",
      "system/.internal/harness-hooks/common/session-start-compact.mjs",
    ]));
    expect(templatePaths).not.toContain(
      "system/.internal/harness-hooks/claude-code/session-start-clear.mjs",
    );
    expect(templatePaths).not.toContain(
      "system/.internal/harness-hooks/claude-code/pre-compact-seed.mjs",
    );
    expect(templatePaths).not.toContain(
      "system/.internal/harness-hooks/claude-code/session-start-compact.mjs",
    );
  });

  it("defines a nonblocking PreCompact seed-write hook for manual and auto compaction", () => {
    const settings = readJson<ClaudeCodeSettingsFragment>(settingsPath);

    expect(settings.hooks.PreCompact).toHaveLength(1);
    const [preCompact] = settings.hooks.PreCompact;
    expect(preCompact).toMatchObject({
      matcher: "manual|auto",
      hooks: [
        {
          type: "command",
          command: "node",
          args: [
            "${CLAUDE_PROJECT_DIR}/.arc/system/.internal/harness-hooks/common/pre-compact-seed.mjs",
          ],
          // eslint-disable-next-line arc/time-limit-class -- the harness setting records seconds
          timeout: 30,
        },
      ],
    });
    expect(existsSync(seedScriptPath)).toBe(true);

    const seedScript = readFileSync(seedScriptPath, "utf8");
    expect(seedScript).toContain("ARC_HOOK_ARC_COMMAND");
    expect(seedScript).toContain("isCodexHarness");
    expect(seedScript).not.toContain("writeSeedHandoff");
    expect(seedScript).toContain("status --session-init --write-compaction-seed --json");
    expect(seedScript).toContain("ARC_HOOK_STALE_BUILD_COMMAND");
    expect(seedScript).toContain("const hookDeadline = Date.now() + 29_000");
    expect(seedScript).toContain("timeout: remainingTimeout()");
    expect(seedScript).toContain("stdio: [\"ignore\", \"pipe\", \"pipe\"]");
    expect(seedScript).toContain("process.exit(0)");
  });

  it("injects session-recover only for SessionStart source compact", () => {
    const settings = readJson<ClaudeCodeSettingsFragment>(settingsPath);

    expect(settings.hooks.SessionStart).toHaveLength(1);
    const [compactGroup] = settings.hooks.SessionStart;
    expect(compactGroup?.matcher).toBe("compact");
    expect(compactGroup?.hooks[0]).toMatchObject({
      type: "command",
      command: "node",
      args: [
        "${CLAUDE_PROJECT_DIR}/.arc/system/.internal/harness-hooks/common/session-start-compact.mjs",
      ],
      // eslint-disable-next-line arc/time-limit-class -- the harness setting records seconds
      timeout: 30,
    });

    const output = runHookScript(compactScriptPath);
    expect(output.suppressOutput).toBe(true);
    expect(output.hookSpecificOutput).toMatchObject({
      hookEventName: "SessionStart",
    });
    expect(output.hookSpecificOutput?.additionalContext).toContain("session-recover.md");
    expect(output.hookSpecificOutput?.additionalContext).toContain("Recovery audit command: arc recover audit.");
    expect(output.hookSpecificOutput?.additionalContext).toContain("Follow the page it prints: on ready it lists");
    expect(output.hookSpecificOutput?.additionalContext).not.toContain("--json");
    // Single boundary marker (no PENDING/COMPLETE bracket) — Claude injects immediately.
    expect(output.hookSpecificOutput?.additionalContext).toContain("=== ARC post-compaction recovery ===");
    // Recovery is mandatory even when residual context feels sufficient — compaction loss is silent.
    expect(output.hookSpecificOutput?.additionalContext).toContain("mandatory even if your context");
    // the kept messages follow the summary, so work done before the compaction reads as if it came after
    expect(output.hookSpecificOutput?.additionalContext).toContain("Everything above this message");
    expect(output.hookSpecificOutput?.additionalContext).toContain("first command after this message is on time");
  });

  it("injects recovery only into the session that compacted, never into a subagent", () => {
    const primary = JSON.parse(runHookScriptRaw(compactScriptPath, hookStdin("SessionStart"))) as HookOutput;
    expect(primary.hookSpecificOutput?.additionalContext).toContain("=== ARC post-compaction recovery ===");

    expect(runHookScriptRaw(compactScriptPath, hookStdin("SessionStart", "a79117b04f216c536"))).toBe("");
  });

  it("does not seed a subagent's own compaction", () => {
    const root = mkdtempSync(join(tmpdir(), "arc-claude-hook-"));
    try {
      const invokedPath = join(root, "seed-invoked");
      const fakeArcPath = join(root, "fake-arc.mjs");
      writeFileSync(fakeArcPath, `import { writeFileSync } from "node:fs";\n`
        + `writeFileSync(${JSON.stringify(invokedPath)}, "");\n`);
      const env = {
        ARC_HOOK_ARC_COMMAND: `"${process.execPath}" "${fakeArcPath}"`,
        ARC_HOOK_HARNESS: "claude-code",
        CLAUDE_PROJECT_DIR: root,
      };

      runHookScriptRaw(seedScriptPath, hookStdin("PreCompact", "a79117b04f216c536"), env);
      expect(existsSync(invokedPath)).toBe(false);

      runHookScriptRaw(seedScriptPath, hookStdin("PreCompact"), env);
      expect(existsSync(invokedPath)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("uses ARC_HOOK_ARC_COMMAND in injected recovery instructions", () => {
    const output = runHookScript(compactScriptPath, { ARC_HOOK_ARC_COMMAND: "npx arc" });

    expect(output.hookSpecificOutput?.additionalContext).toContain(
      "Recovery audit command: npx arc recover audit.",
    );
  });

  describe("rewrites the seed at the compaction boundary", () => {
    const SEED_ARGS = ["status", "--session-init", "--write-compaction-seed", "--json", "--skip-projection"];
    const FAKE_ARC = [
      "import { spawn } from \"node:child_process\";",
      "import { writeFileSync } from \"node:fs\";",
      "const [record, mode] = [process.env.FAKE_ARC_RECORD, process.env.FAKE_ARC_MODE];",
      "writeFileSync(record, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), pid: process.pid }));",
      "if (mode === \"written\") console.log(JSON.stringify({ compactionSeedWrite: { status: \"written\", path: \"seed.json\" } }));",
      "if (mode === \"declined\") console.log(JSON.stringify({ compactionSeedWrite: { status: \"skipped\", reason: \"dirty-locus\" } }));",
      "if (mode === \"failed\") { console.error(\"seed write failed\"); process.exit(1); }",
      "if (mode === \"hung\") setTimeout(() => {}, 60_000);",
      "if (mode === \"late-writer\") {",
      "  const write = `setTimeout(() => require(\"node:fs\").writeFileSync(${JSON.stringify(process.env.FAKE_ARC_LATE)}, \"late\"), 3000)`;",
      "  spawn(process.execPath, [\"-e\", write], { stdio: \"ignore\" });",
      "  setTimeout(() => {}, 60_000);",
      "}",
    ].join("\n");

    function runCompact(mode: string, agentId?: string, env: NodeJS.ProcessEnv = {}) {
      const root = mkdtempSync(join(tmpdir(), "arc-claude-boundary-"));
      try {
        const fakeArcPath = join(root, "fake-arc.mjs");
        const record = join(root, "record.json");
        writeFileSync(fakeArcPath, FAKE_ARC);
        const started = Date.now();
        const output = runHookScriptRaw(compactScriptPath, hookStdin("SessionStart", agentId), {
          ARC_HOOK_ARC_COMMAND: `"${process.execPath}" "${fakeArcPath}"`,
          ARC_HOOK_SEED_TIMEOUT_MS: "2000",
          CLAUDE_PROJECT_DIR: root,
          FAKE_ARC_MODE: mode,
          FAKE_ARC_RECORD: record,
          ...env,
        });
        const invoked = existsSync(record)
          ? JSON.parse(readFileSync(record, "utf8")) as { args: string[]; cwd: string; pid: number }
          : null;
        if (invoked !== null) {
          try {
            process.kill(invoked.pid, "SIGKILL");
          } catch {
            // Already exited.
          }
        }
        const context = output === ""
          ? null
          : (JSON.parse(output) as HookOutput).hookSpecificOutput?.additionalContext?.replace(fakeArcPath, "<arc>") ?? null;
        const ranInProject = invoked !== null && realpathSync.native(invoked.cwd) === realpathSync.native(root);
        return { context, invoked, ranInProject, elapsedMs: Date.now() - started };
      } finally {
        // Windows can hold the directory briefly after the killed command exits.
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }

    it("runs the seed command in the project directory before injecting", () => {
      const { context, invoked, ranInProject } = runCompact("written");

      expect(invoked?.args).toEqual(SEED_ARGS);
      expect(ranInProject).toBe(true);
      expect(context).toContain("=== ARC post-compaction recovery ===");
    });

    it("injects the same recovery requirement whether the seed is written, declined, failed or hung", () => {
      const written = runCompact("written");
      const outcomes = [runCompact("declined"), runCompact("failed"), runCompact("hung")];

      expect(written.context).toContain("Recovery audit command:");
      for (const outcome of outcomes) {
        expect(outcome.invoked?.args).toEqual(SEED_ARGS);
        expect(outcome.context).toBe(written.context);
      }
      expect(outcomes[2]!.elapsedMs).toBeLessThan(15_000);
    }, timeLimit("derived43790ms"));

    it("stops every process the seed command started once the budget expires", async () => {
      const lateDir = mkdtempSync(join(tmpdir(), "arc-claude-late-"));
      try {
        const late = join(lateDir, "late-write");
        const { context, elapsedMs } = runCompact("late-writer", undefined, {
          ARC_HOOK_SEED_TIMEOUT_MS: "500",
          FAKE_ARC_LATE: late,
        });
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, 4_000 - elapsedMs)));

        expect(context).toContain("=== ARC post-compaction recovery ===");
        expect(existsSync(late)).toBe(false);
      } finally {
        rmSync(lateDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }, timeLimit("derived43790ms"));

    it("does not seed a subagent's compaction", () => {
      const { context, invoked } = runCompact("written", "a79117b04f216c536");

      expect(invoked).toBeNull();
      expect(context).toBeNull();
    });
  });

  it("does not hook SessionStart source clear", () => {
    const settings = readJson<ClaudeCodeSettingsFragment>(settingsPath);
    const clearGroup = settings.hooks.SessionStart.find((group) => group.matcher === "clear");

    expect(clearGroup).toBeUndefined();
  });
});
