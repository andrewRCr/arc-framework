import { appendFileSync, constants, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// a session's mark says it has compacted and not yet sent the recovery audit. its
// name is the session ID, which stays the same across a compaction and a resume, and
// its length counts the calls turned back so far. the folder is one that ARC keeps
// for this machine alone, so a mark is never saved, synced or in a checkout's way.

// how long Claude Code keeps an unused session by default, so one that can still be
// resumed keeps its mark
const markMaxAgeMs = 30 * 24 * 60 * 60 * 1000;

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
    writeFileSync(markPath(sessionId), "");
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
    return statSync(markPath(sessionId)).size;
  } catch {
    return null;
  }
}

/** count one refusal; false when it can't be counted, since it could then repeat forever */
export function countRefusal(sessionId) {
  try {
    // appending keeps calls refused at the same moment from losing each other's count
    appendFileSync(markPath(sessionId), ".", { flag: constants.O_WRONLY | constants.O_APPEND });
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
