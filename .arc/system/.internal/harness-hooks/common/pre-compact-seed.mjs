import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import {
  readHookInput,
  reapExpiredRecoveryArtifacts,
  resolveCodexExecutionCheckout,
  writeFallbackPendingMarker,
  writePendingMarker,
} from "./codex-recovery-marker.mjs";

// Read the PreCompact payload's `session_id` (drains stdin in the same call) so the
// marker is scoped to a key the later reader hooks share — see codex-recovery-marker.
const { sessionId, agentId, raw } = readHookInput();

// A subagent's own compaction carries its parent's session_id: seeding or arming
// here would overwrite the parent's seed and mark the parent's session pending.
if (agentId !== null) process.exit(0);

const hookCwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const arcCommand = process.env.ARC_HOOK_ARC_COMMAND?.trim() || "arc";
const staleBuildCommand = process.env.ARC_HOOK_STALE_BUILD_COMMAND?.trim() || "";
const env = { ...process.env };
const hookDeadline = Date.now() + 29_000;
const cwd = isCodexHarness() ? resolveCodexExecutionCheckout(raw) ?? hookCwd : hookCwd;

try {
  reapExpiredRecoveryArtifacts();
  const seedAttempt = await runWithStaleBuildRepair("seed command", runSeedCommand);
  if (isCodexHarness()) {
    if (seedAttempt.failure === null) {
      writeMarkerFromResult(seedAttempt.result);
    } else {
      writeFallbackPendingMarker(seedAttempt.failure, sessionId);
    }
  }
} catch {
  // PreCompact must never block compaction; recovery will surface seed failures.
}

process.exit(0);

// The pending marker feeds Codex's PostToolUse / UserPromptSubmit recovery
// injection; Claude Code injects via SessionStart(compact) and must not mint
// markers nothing consumes. ARC_HOOK_HARNESS is authoritative when set;
// otherwise CLAUDE_PROJECT_DIR (set by Claude Code for its hooks) is the tell.
function isCodexHarness() {
  const harness = process.env.ARC_HOOK_HARNESS?.trim().toLowerCase();
  if (harness) {
    return harness !== "claude-code";
  }
  return !process.env.CLAUDE_PROJECT_DIR?.trim();
}

// Skip projection: compaction must never take an agent's in-progress record edits into the store. They stay pending,
// and the seed records them as dirty for recovery to compare.
function runSeedCommand() {
  return runCommand(`${arcCommand} status --session-init --write-compaction-seed --json --skip-projection`, {
    stdio: ["ignore", "pipe", "pipe"],
    timeout: remainingTimeout(),
  });
}

async function runWithStaleBuildRepair(label, run) {
  let result = await run();
  if (!shouldRetryAfterBuild(result)) return { result, failure: null };

  const build = await runCommand(staleBuildCommand, { timeout: remainingTimeout(20_000) });
  if (build.status !== 0) {
    return { result, failure: commandFailureMessage("stale-build repair", build) };
  }

  result = await run();
  return hasStaleBuildWarning(result)
    ? { result, failure: `${label} remained stale after repair` }
    : { result, failure: null };
}

function runCommand(command, { stdio = "ignore", timeout }) {
  const child = spawn(command, {
    cwd,
    env,
    shell: true,
    stdio,
    windowsHide: true,
    detached: process.platform !== "win32",
  });

  return new Promise((resolveResult) => {
    let stdout = "";
    let stderr = "";
    let failure;
    let closeTimer;
    const timer = setTimeout(() => terminate(new Error("command timed out")), timeout);

    // Close includes drained stdout/stderr. A descendant retaining a pipe still counts against the deadline.
    child.once("close", finish);
    child.once("error", (error) => {
      failure ??= error;
      finish(null, null);
    });
    child.stdout?.setEncoding("utf8").on("data", (chunk) => {
      stdout = captureOutput(stdout, chunk);
    });
    child.stderr?.setEncoding("utf8").on("data", (chunk) => {
      stderr = captureOutput(stderr, chunk);
    });

    function captureOutput(output, chunk) {
      if (failure) return output;
      const combined = output + chunk;
      // Preserve spawnSync's 1 MiB per-stream output bound.
      if (Buffer.byteLength(combined) <= 1024 * 1024) return combined;
      terminate(new Error("command output exceeded 1 MiB"));
      return output;
    }

    function terminate(error) {
      failure = error;
      clearTimeout(timer);
      killProcessTree(child.pid);
      closeTimer = setTimeout(() => finish(null, null), Math.max(0, Math.min(1_000, hookDeadline - Date.now())));
    }

    function finish(status, signal) {
      clearTimeout(timer);
      clearTimeout(closeTimer);
      resolveResult({ status: failure ? null : status, signal, stdout, stderr, error: failure });
    }
  });
}

// Match SessionStart(compact): kill the POSIX process group or the Windows tree rooted at the shell.
function killProcessTree(pid) {
  if (pid === undefined) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
        timeout: 1_000,
      });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    // Already gone.
  }
}

function remainingTimeout(maximum = Number.POSITIVE_INFINITY) {
  // A caller may shorten the PreCompact command budget without raising either default limit.
  const requested = Number(process.env.ARC_HOOK_PRECOMPACT_TIMEOUT_MS);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, maximum) : maximum;
  return Math.max(1, Math.min(limit, hookDeadline - Date.now() - 250));
}

function shouldRetryAfterBuild(result) {
  return staleBuildCommand.length > 0 && hasStaleBuildWarning(result);
}

function hasStaleBuildWarning(result) {
  const stderr = typeof result.stderr === "string" ? result.stderr : "";
  const stdout = typeof result.stdout === "string" ? result.stdout : "";
  return `${stderr}\n${stdout}`.includes("arc dev build is stale");
}

function writeMarkerFromResult(result) {
  if (result.status !== 0) {
    writeFallbackPendingMarker(seedCommandFailureMessage(result), sessionId);
    return;
  }
  if (typeof result.stdout !== "string") {
    writeFallbackPendingMarker("seed command produced no JSON envelope", sessionId);
    return;
  }

  let envelope;
  try {
    envelope = JSON.parse(result.stdout);
  } catch (err) {
    writeFallbackPendingMarker(`seed command produced malformed JSON: ${errorMessage(err)}`, sessionId);
    return;
  }

  const write = envelope?.compactionSeedWrite;
  const expectedPath = expectedSeedPath(envelope);
  if (
    write?.status === "written"
    && typeof write.path === "string"
    && expectedPath !== null
    && samePath(write.path, expectedPath)
  ) {
    writePendingMarker(write.path, sessionId);
    return;
  }

  writeFallbackPendingMarker(seedWriteFailureMessage(write, expectedPath), sessionId);
}

function expectedSeedPath(envelope) {
  const identity = typeof envelope?.identity?.identity === "string" ? envelope.identity.identity : "";
  if (!isSafeIdentitySegment(identity)) return null;
  return join(arcRoot(cwd), ".arc", "user", identity, ".internal", "compaction-seed.json");
}

// Resolve the ARC root the way the `arc` CLI's resolveArcRoot does: walk up from
// the hook's base dir to the nearest ancestor whose `.arc/` marks a project
// (machine configuration alone, `.arc/config.yml` without `.arc/system/`, does
// not). The seed is
// written under that root (the emitter resolves it identically), which is not
// necessarily the raw base dir when the hook runs from a subdirectory or a linked
// worktree — so matching this walk-up keeps expectedSeedPath equal to the emitter's
// reported write path. Falls back to the base dir when no `.arc/` is found (the
// seed write would itself fail there, so the check still fails safe).
function arcRoot(startDir) {
  let dir = resolve(startDir);
  for (;;) {
    const marker = join(dir, ".arc");
    if (existsSync(marker) && (!existsSync(join(marker, "config.yml")) || existsSync(join(marker, "system")))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(startDir);
    dir = parent;
  }
}

function samePath(actual, expected) {
  return resolve(cwd, actual) === resolve(cwd, expected);
}

function isSafeIdentitySegment(identity) {
  return (
    identity !== ""
    && identity !== "."
    && identity !== ".."
    && !identity.startsWith(".")
    && !hasControlCharacter(identity)
    && !/[<>:"/\\|?*]/u.test(identity)
    && !/[. ]$/u.test(identity)
    && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(identity)
  );
}

function hasControlCharacter(value) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1F || code === 0x7F) return true;
  }
  return false;
}

function seedCommandFailureMessage(result) {
  return commandFailureMessage("seed command", result);
}

function commandFailureMessage(label, result) {
  const status = result.status === null ? "unknown" : String(result.status);
  const signal = typeof result.signal === "string" ? ` signal ${result.signal}` : "";
  const error = result.error instanceof Error ? result.error.message : null;
  const stderr = firstNonEmptyLine(result.stderr);
  const stdout = firstNonEmptyLine(result.stdout);
  const detail = stderr ?? stdout ?? error;
  return `${label} exited ${status}${signal}${detail ? `: ${detail}` : ""}`;
}

function seedWriteFailureMessage(write, expectedPath) {
  if (write?.status === "written") {
    if (expectedPath === null) return "seed command reported a written seed for an unsafe identity";
    return "seed command reported an unexpected seed path";
  }
  if (typeof write?.status === "string") {
    const reason = typeof write.reason === "string" ? ` (${write.reason})` : "";
    const message = typeof write.message === "string" ? `: ${write.message}` : "";
    return `seed write ${write.status}${reason}${message}`;
  }
  return "seed command did not report compactionSeedWrite";
}

function firstNonEmptyLine(value) {
  if (typeof value !== "string") return null;
  for (const line of value.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

function errorMessage(err) {
  return err instanceof Error ? err.message : String(err);
}
