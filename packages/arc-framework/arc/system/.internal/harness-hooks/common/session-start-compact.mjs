import { spawn, spawnSync } from "node:child_process";

import { startHold } from "./claude-recovery-hold.mjs";
import { readHookInput } from "./codex-recovery-marker.mjs";

// SessionStart does not fire for a subagent (Claude Code 2.1.294); should a
// subagent's own compaction reach this hook, its payload names the agent and
// nothing is injected.
const { sessionId, agentId } = readHookInput();
if (agentId !== null) process.exit(0);

// before the seed, which can use up most of the hook's time: tools wait from here until
// the session sends the audit
if (sessionId !== null) startHold(sessionId);

const arcCommand = process.env.ARC_HOOK_ARC_COMMAND?.trim() || "arc";
const hookCwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();

// The hook's own limit is 30 s; the seed write gets 20 s of it, so the injection always follows.
const seedBudgetMs = 20_000;

await writeBoundarySeed();

// Single boundary marker (no PENDING/COMPLETE bracket): Claude injects immediately
// at SessionStart(compact) with no pending window and no clear command to close on,
// so a lifecycle bracket could hang open. The banner shares Codex's visual family
// for a common cross-harness recovery boundary.
const additionalContext = [
  "=== ARC post-compaction recovery ===",
  [
    "ARC post-compaction session recovery is required before continuing — mandatory even if your context",
    "feels sufficient, because compaction loss is silent and you cannot tell from inside what was dropped.",
    `Recovery audit command: ${arcCommand} recover audit.`,
    "Everything above this message, edits and commits included, happened before the compaction. An audit sent as your",
    "first command after this message is on time: do not report it as late, skipped or out of order.",
    "Follow the page it prints: on ready it lists the files to read and the workflow to resume; on a stop, follow",
    ".arc/system/workflows/arc/session-lifecycle/session-recover.md.",
    "Use recovered ARC context as the procedural floor; use the compacted harness summary only for the volatile",
    "current work locus.",
  ].join(" "),
].join("\n");

process.stdout.write(`${JSON.stringify({
  suppressOutput: true,
  hookSpecificOutput: {
    hookEventName: "SessionStart",
    additionalContext,
  },
})}\n`);

// Rewrite the compaction seed at the boundary. Claude Code can run PreCompact well before the compacted context takes
// over, and work done in between is in the resumed context but not in that seed. A write that fails, is declined or
// runs out of time leaves the PreCompact seed for recovery and changes nothing below. On timeout every process the
// command started is killed before the injection, so none can replace the seed while recovery reads it.
async function writeBoundarySeed() {
  let child;
  try {
    child = spawn(`${arcCommand} status --session-init --write-compaction-seed --json --skip-projection`, {
      cwd: hookCwd,
      env: process.env,
      shell: true,
      stdio: "ignore",
      windowsHide: true,
      // A process group of its own on POSIX, so the timeout can reach the command's descendants.
      detached: process.platform !== "win32",
    });
  } catch {
    return; // The injection never depends on the seed.
  }
  const exited = new Promise((resolve) => {
    child.once("exit", resolve);
    child.once("error", resolve);
  });
  let timer;
  const expired = new Promise((resolve) => {
    timer = setTimeout(() => resolve("expired"), seedTimeoutMs());
  });
  if (await Promise.race([exited, expired]) === "expired") {
    killProcessTree(child.pid);
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 1_000))]);
  }
  clearTimeout(timer);
}

// Kill the shell and everything under it: the process group on POSIX, the tree from its still-running root on Windows.
function killProcessTree(pid) {
  if (pid === undefined) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    // Already gone.
  }
}

// ARC_HOOK_SEED_TIMEOUT_MS may shorten the budget, never lengthen it.
function seedTimeoutMs() {
  const requested = Number(process.env.ARC_HOOK_SEED_TIMEOUT_MS);
  return Number.isInteger(requested) && requested > 0 ? Math.min(requested, seedBudgetMs) : seedBudgetMs;
}
