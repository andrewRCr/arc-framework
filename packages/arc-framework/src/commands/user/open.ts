/**
 * Per-WU user workspace lifecycle: open a `user/{identity}/{wuName}/` subdir
 * and seed its SESSION-NOTES.md from the internal template.
 *
 * @module
 */

import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";

import { materializeWorkUnitSessionNotesPath } from "../../lib/handoff/session-notes-path.js";
import { ensureDir } from "../../lib/template/index.js";
import type { UserIOContext, UserOpenOptions } from "./types.js";

/**
 * Open a per-WU user workspace subdir at `user/{identity}/{wuName}/`, seeding
 * `SESSION-NOTES.md` from the internal template when absent.
 *
 * Idempotent — an existing subdir and existing SESSION-NOTES are preserved so
 * repeat invocations against the same WU don't clobber in-flight edits.
 * Operates only on the target workspace.
 */
export async function runUserOpen(options: UserOpenOptions): Promise<void> {
  const { cwd, io, identity, wuName, internalTemplateDir, sessionNotesSeed } = options;
  const seedPath = materializeWorkUnitSessionNotesPath(cwd, identity, wuName);
  const wuDir = dirname(seedPath);

  await ensureDir(wuDir, io.mkdir);

  if (await fileExists(io, seedPath)) {
    return;
  }
  const content =
    sessionNotesSeed
    ?? await io.readFile(join(internalTemplateDir, "user", "SESSION-NOTES.md"));
  await io.writeFile(seedPath, content);
}

async function fileExists(io: UserIOContext, path: string): Promise<boolean> {
  try {
    await io.readFile(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove a per-WU user subdir that the caller has determined is safe to retire.
 */
export async function removeStaleUserWuSubdir(options: {
  cwd: string;
  identity: string;
  subdir: string;
}): Promise<void> {
  const staleDir = join(options.cwd, ".arc", "user", options.identity, options.subdir);
  await rm(staleDir, { recursive: true, force: true });
}
