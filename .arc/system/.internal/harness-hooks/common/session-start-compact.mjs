import { spawnSync } from "node:child_process";

import { readHookInput } from "./codex-recovery-marker.mjs";

// SessionStart does not fire for a subagent (Claude Code 2.1.294); should a
// subagent's own compaction reach this hook, its payload names the agent and
// nothing is injected.
const { agentId } = readHookInput();
if (agentId !== null) process.exit(0);

const arcCommand = process.env.ARC_HOOK_ARC_COMMAND?.trim() || "arc";
const hookCwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();

// The hook's own limit is 30 s; the seed write gets 20 s of it, so the injection always follows.
const seedBudgetMs = 20_000;

writeBoundarySeed();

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
// runs out of time leaves the PreCompact seed for recovery and changes nothing below. Output is discarded, so a
// process the command leaves behind cannot hold the hook open.
function writeBoundarySeed() {
  try {
    spawnSync(`${arcCommand} status --session-init --write-compaction-seed --json --skip-projection`, {
      cwd: hookCwd,
      env: process.env,
      shell: true,
      stdio: "ignore",
      timeout: seedTimeoutMs(),
      killSignal: "SIGKILL",
      windowsHide: true,
    });
  } catch {
    // The injection never depends on the seed.
  }
}

// ARC_HOOK_SEED_TIMEOUT_MS may shorten the budget, never lengthen it.
function seedTimeoutMs() {
  const requested = Number(process.env.ARC_HOOK_SEED_TIMEOUT_MS);
  return Number.isInteger(requested) && requested > 0 ? Math.min(requested, seedBudgetMs) : seedBudgetMs;
}
