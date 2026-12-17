import { describe, it, expect } from "vitest";
import { join, resolve } from "node:path";

import {
  resolveSessionNotesPath,
  resolveWorkUnitSessionNotesPath,
} from "../../../src/lib/handoff/session-notes-path.js";
import type {
  SessionNotesPathIO,
  WorkUnitSessionNotesPathIO,
} from "../../../src/lib/handoff/session-notes-path.js";
import type { DirEntry } from "../../../src/lib/git/index.js";

const CWD = resolve("/repo");
const IDENTITY = "test-user";
const USER_DIR = join(CWD, ".arc", "user", IDENTITY);

function makeIO(entriesOrError: DirEntry[] | Error): SessionNotesPathIO {
  return {
    readDir: async (dirPath: string) => {
      expect(dirPath).toBe(USER_DIR);
      if (entriesOrError instanceof Error) {
        throw entriesOrError;
      }
      return entriesOrError;
    },
  };
}

function makeAccessIO(expectedPath: string, error?: NodeJS.ErrnoException): WorkUnitSessionNotesPathIO {
  return {
    access: async (path: string) => {
      expect(path).toBe(expectedPath);
      if (error !== undefined) throw error;
    },
  };
}

describe("resolveSessionNotesPath", () => {
  it("returns the subdir path when a single <wu-name>/SESSION-NOTES.md entry exists", async () => {
    const io = makeIO([
      { name: "feature-x/SESSION-NOTES.md", size: 100 },
      { name: "INBOX.USER.md", size: 50 },
      { name: "WORKING-MEMORY.md", size: 30 },
    ]);

    const result = await resolveSessionNotesPath(CWD, IDENTITY, io);

    expect(result).toBe(join(USER_DIR, "feature-x", "SESSION-NOTES.md"));
  });

  it("returns null when multiple <wu-name>/SESSION-NOTES.md entries are present (can't pick safely)", async () => {
    const io = makeIO([
      { name: "feature-x/SESSION-NOTES.md", size: 100 },
      { name: "feature-y/SESSION-NOTES.md", size: 80 },
    ]);

    const result = await resolveSessionNotesPath(CWD, IDENTITY, io);

    expect(result).toBeNull();
  });

  it("returns null when no SESSION-NOTES is present under the user dir", async () => {
    const io = makeIO([
      { name: "INBOX.USER.md", size: 50 },
      { name: "WORKING-MEMORY.md", size: 30 },
    ]);

    const result = await resolveSessionNotesPath(CWD, IDENTITY, io);

    expect(result).toBeNull();
  });

  it("returns null when readDir throws (graceful failure on missing user dir)", async () => {
    const io = makeIO(new Error("ENOENT: no such directory"));

    const result = await resolveSessionNotesPath(CWD, IDENTITY, io);

    expect(result).toBeNull();
  });

  it("ignores deeper-nested SESSION-NOTES paths (single-segment subdir only)", async () => {
    // Per the per-WU subdir layout: exactly one segment under user/{identity}/.
    // Files at deeper depths (e.g., user/{identity}/<wu>/sub/SESSION-NOTES.md)
    // are not part of the convention and must not match.
    const io = makeIO([
      { name: "feature-x/nested/SESSION-NOTES.md", size: 100 },
    ]);

    const result = await resolveSessionNotesPath(CWD, IDENTITY, io);

    expect(result).toBeNull();
  });
});

describe("resolveWorkUnitSessionNotesPath", () => {
  const expectedPath = join(USER_DIR, "feature-y", "SESSION-NOTES.md");

  it("resolves only the requested work-unit path", async () => {
    const result = await resolveWorkUnitSessionNotesPath(
      CWD,
      IDENTITY,
      "feature-y",
      makeAccessIO(expectedPath),
    );

    expect(result).toEqual({
      status: "resolved",
      path: expectedPath,
    });
  });

  it("distinguishes normal absence from an unreadable target", async () => {
    const missing = Object.assign(new Error("missing"), { code: "ENOENT" });
    await expect(resolveWorkUnitSessionNotesPath(
      CWD,
      IDENTITY,
      "feature-y",
      makeAccessIO(expectedPath, missing),
    )).resolves.toEqual({ status: "absent" });

    const unreadable = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    await expect(resolveWorkUnitSessionNotesPath(
      CWD,
      IDENTITY,
      "feature-y",
      makeAccessIO(expectedPath, unreadable),
    )).resolves.toEqual({
      status: "error",
      message: "Unable to access SESSION-NOTES: EACCES: permission denied",
    });
  });

  it("rejects invalid semantic operands before filesystem access", async () => {
    let accessed = false;
    await expect(resolveWorkUnitSessionNotesPath(
      CWD,
      "bad/identity",
      "feature-y",
      { access: async () => { accessed = true; } },
    )).rejects.toThrow();
    expect(accessed).toBe(false);
  });
});
