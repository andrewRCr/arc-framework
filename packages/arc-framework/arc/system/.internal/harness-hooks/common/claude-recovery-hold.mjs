import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// a session's mark says it has compacted and not yet sent the recovery audit. its
// name is the session ID, which stays the same across a compaction and a resume, and
// its content counts the calls turned back so far. the folder is one that ARC keeps
// for this machine alone, so a mark is never saved, synced or in a checkout's way.
const markMaxAgeMs = 24 * 60 * 60 * 1000;

function marksDir() {
  return join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), ".arc", "system", ".local", "recovery-hold");
}

function markPath(sessionId) {
  return join(marksDir(), encodeURIComponent(sessionId));
}

/** hold a session's tools, and clear the marks that ended sessions left behind */
export function startHold(sessionId) {
  try {
    mkdirSync(marksDir(), { recursive: true });
    clearOldMarks();
    writeFileSync(markPath(sessionId), "0");
  } catch {
    // without a mark nothing is held, and the injected instruction still stands
  }
}

/** free a session's tools */
export function endHold(sessionId) {
  try {
    rmSync(markPath(sessionId), { force: true });
  } catch {
    // a mark that can't be removed still stops holding at the refusal limit
  }
}

/** count of calls turned back so far, or null when the session is not held */
export function refusedCalls(sessionId) {
  try {
    return Number.parseInt(readFileSync(markPath(sessionId), "utf8"), 10) || 0;
  } catch {
    return null;
  }
}

/** record the count; false when it can't be kept, since an uncounted refusal could repeat forever */
export function recordRefusals(sessionId, count) {
  try {
    writeFileSync(markPath(sessionId), String(count));
    return true;
  } catch {
    return false;
  }
}

function clearOldMarks() {
  for (const name of readdirSync(marksDir())) {
    const path = join(marksDir(), name);
    try {
      if (Date.now() - statSync(path).mtimeMs > markMaxAgeMs) rmSync(path, { force: true });
    } catch {
      // another session may have removed it first
    }
  }
}
