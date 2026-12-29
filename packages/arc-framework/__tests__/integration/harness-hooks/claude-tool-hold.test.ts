/** Claude Code's tools wait after a compaction until the session has sent the recovery audit */
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isMachineLocalProjectionPath } from "../../../src/lib/store/projection/discovery-exclusions.js";
import { resolvePackagedInstall } from "../../helpers/init-temp-repo.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

const hookRoot = resolve(import.meta.dirname, "../../../arc/system/.internal/harness-hooks");
const SESSION = "8775846a-ff57-4f58-ae0d-e378343ffdc9";
const OTHER_SESSION = "1c0f2d5e-0b52-4f0e-9d5b-6f4c1f0a7b11";
const AGENT = { agent_id: "a79117b04f216c536", agent_type: "general-purpose" };

interface Settings {
  hooks: Record<string, { matcher: string; hooks: { type: string; command: string; args: string[]; timeout: number }[] }[]>;
}

let project: string;

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), "arc-claude-hold-"));
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** stands in for the seed command: it succeeds at once and writes nothing */
const NO_SEED = `"${process.execPath}" -e 0 --`;

function runHook(script: string, payload: object, env: NodeJS.ProcessEnv = {}): string {
  return execFileSync(process.execPath, [join(hookRoot, "common", script)], {
    encoding: "utf8",
    input: JSON.stringify(payload),
    env: {
      ...process.env,
      ARC_HOOK_ARC_COMMAND: "arc",
      CLAUDE_PROJECT_DIR: project,
      ...env,
    },
  });
}

function compact(session = SESSION, arcCommand = NO_SEED): void {
  runHook("session-start-compact.mjs", { hook_event_name: "SessionStart", source: "compact", session_id: session },
    { ARC_HOOK_ARC_COMMAND: arcCommand });
}

/** send one tool call through the hook: the refusal's text, or null when the call goes ahead */
function call(tool: string, input: object = {}, extra: object = {}): string | null {
  const output = runHook("pre-tool-use-hold.mjs", {
    hook_event_name: "PreToolUse", session_id: SESSION, tool_name: tool, tool_input: input, ...extra,
  });
  if (output === "") return null;
  const { hookSpecificOutput } = JSON.parse(output) as {
    hookSpecificOutput: { hookEventName: string; permissionDecision: string; permissionDecisionReason: string };
  };
  expect(hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });
  return hookSpecificOutput.permissionDecisionReason;
}

const shell = (command: string, extra: object = {}) => call("Bash", { command }, extra);

/** send one shell call without waiting for others to finish */
async function shellAtOnce(session: string): Promise<void> {
  const running = promisify(execFile)(process.execPath, [join(hookRoot, "common", "pre-tool-use-hold.mjs")], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
  });
  running.child.stdin!.end(JSON.stringify({ session_id: session, tool_name: "Bash", tool_input: { command: "git status" } }));
  expect((await running).stdout).toContain("deny");
}

const marksDir = () => join(project, ".arc", "system", ".local", "recovery-hold");
const marks = () => existsSync(marksDir()) ? readdirSync(marksDir()).sort() : [];

describe("holding Claude Code's tools until the recovery audit is sent", () => {
  it("turns back a shell command, an edit and an agent after a compaction, naming the audit", () => {
    compact();

    expect(shell("git status")).toContain("Run `arc recover audit`, then send this call again.");
    expect(call("Edit", { file_path: "a.ts" })).toContain("arc recover audit");
    expect(call("Agent", { prompt: "go" })).toContain("arc recover audit");
  });

  it.each([
    ["Bash", "arc recover audit"],
    ["Bash", "cd /work/project && npx arc recover audit 2>&1 | head -80"],
    ["Bash", "cd \"/work/my project\" && timeout 90 npx arc recover audit </dev/null"],
    ["PowerShell", "npx arc recover audit"],
  ])("lets %s send `%s` and everything after it", (tool, command) => {
    compact();

    expect(call(tool, { command })).toBeNull();
    expect(shell("git status")).toBeNull();
    expect(marks()).toEqual([]);
  });

  it.each([
    "rg -n 'arc recover audit' docs",
    "git log --grep=\"recover audit\"",
    "echo \"npx arc recover audit\"",
    "rg -F \"Run \\\"arc recover audit\\\"\" docs",
    "rg recover \"docs with spaces\" audit",
  ])("turns back `%s`, which only mentions the audit", (command) => {
    compact();

    expect(shell(command)).not.toBeNull();
    expect(shell("git status")).not.toBeNull();
  });

  it("holds no session that has not compacted", () => {
    expect(shell("git status")).toBeNull();

    compact(OTHER_SESSION);
    expect(shell("git status")).toBeNull();
  });

  it("lets reads and searches through without ending the hold", () => {
    compact();

    for (const tool of ["Read", "Grep", "Glob", "ToolSearch"]) expect(call(tool)).toBeNull();
    expect(shell("git status")).not.toBeNull();
  });

  it("never holds a subagent, and a subagent's audit does not free the session", () => {
    compact();

    expect(shell("git status", AGENT)).toBeNull();
    expect(shell("arc recover audit", AGENT)).toBeNull();
    expect(shell("git status")).not.toBeNull();
  });

  it("holds a session started as a named agent, whose calls carry a type and no agent ID", () => {
    compact();

    expect(shell("git status", { agent_type: "reviewer" })).not.toBeNull();
  });

  it("ends by itself after five refused calls", () => {
    compact();

    for (let refused = 1; refused <= 5; refused++) expect(shell("git status")).not.toBeNull();
    expect(shell("git status")).toBeNull();
    expect(marks()).toEqual([]);
  });

  it("counts every call that is refused at the same moment", async () => {
    const sessions = ["one", "two", "three", "four"];
    for (const session of sessions) compact(session);

    await Promise.all(sessions.flatMap((session) => [1, 2, 3, 4, 5].map(() => shellAtOnce(session))));

    for (const session of sessions) expect(shell("git status", { session_id: session }), session).toBeNull();
  });

  it("holds again after the next compaction, with a full count", () => {
    compact();
    for (let refused = 1; refused <= 4; refused++) shell("git status");

    compact();
    for (let refused = 1; refused <= 5; refused++) expect(shell("git status")).not.toBeNull();
  });

  it("starts the hold before the seed command runs, so a slow seed can't leave it out", () => {
    const seen = join(project, "seen.json");
    const fakeArc = join(project, "fake-arc.mjs");
    writeFileSync(fakeArc, `import { readdirSync, writeFileSync } from "node:fs";\n`
      + `writeFileSync(${JSON.stringify(seen)}, JSON.stringify(readdirSync(${JSON.stringify(marksDir())})));\n`);

    compact(SESSION, `"${process.execPath}" "${fakeArc}"`);

    expect(JSON.parse(readFileSync(seen, "utf8"))).toEqual([SESSION]);
  });

  it("keeps a session's mark for as long as the session can be resumed, then clears it", () => {
    const age = (days: number) => {
      const then = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      utimesSync(join(marksDir(), OTHER_SESSION), then, then);
    };
    compact(OTHER_SESSION);

    age(29);
    compact();
    expect(marks()).toEqual([OTHER_SESSION, SESSION]);

    age(31);
    compact();
    expect(marks()).toEqual([SESSION]);
  });

  it("lets a call through when the mark can't be read or counted", () => {
    compact();
    const mark = join(marksDir(), SESSION);

    chmodSync(mark, 0o444);
    expect(shell("git status")).toBeNull();

    rmSync(mark, { force: true });
    mkdirSync(mark);
    expect(shell("git status")).toBeNull();
  });

  it("keeps its marks where ARC holds files for this machine alone", () => {
    compact();

    const mark = join(".arc", "system", ".local", "recovery-hold", SESSION);
    expect(existsSync(join(project, mark))).toBe(true);
    expect(isMachineLocalProjectionPath(mark.replaceAll("\\", "/"))).toBe(true);
  });

  it("starts no hold when the payload names no session", () => {
    runHook("session-start-compact.mjs", {}, { ARC_HOOK_ARC_COMMAND: NO_SEED });

    expect(marks()).toEqual([]);
  });
});

describe("the shipped Claude Code recipe", () => {
  const settings = JSON.parse(
    readFileSync(join(hookRoot, "claude-code", "compaction-recovery.settings.json"), "utf8"),
  ) as Settings;

  it("runs the hold before every tool but reads and searches", () => {
    const [group, ...others] = settings.hooks.PreToolUse ?? [];
    expect(others).toEqual([]);
    const held = new RegExp(group!.matcher, "u");

    for (const tool of ["Read", "Grep", "Glob", "ToolSearch"]) expect(held.test(tool), tool).toBe(false);
    for (const tool of ["Bash", "PowerShell", "Edit", "Write", "Agent", "Skill", "ReadMcpResourceTool", "mcp__docs__Read"]) {
      expect(held.test(tool), tool).toBe(true);
    }
  });

  it("starts a script that the package installs", async () => {
    const { installed } = await resolvePackagedInstall();
    const [hook] = settings.hooks.PreToolUse![0]!.hooks;

    expect(hook).toMatchObject({ type: "command", command: "node",
    // eslint-disable-next-line arc/time-limit-class -- the assertion checks the exact timeout in seconds from the hook settings
    timeout: unscaledTimeLimit(10),
  });
    const script = basename(hook!.args[0]!);
    expect(hook!.args).toEqual([`\${CLAUDE_PROJECT_DIR}/.arc/system/.internal/harness-hooks/common/${script}`]);
    expect(installed.map(({ templatePath }) => templatePath)).toEqual(expect.arrayContaining([
      `system/.internal/harness-hooks/common/${script}`,
      "system/.internal/harness-hooks/common/claude-recovery-hold.mjs",
    ]));
  });
});
