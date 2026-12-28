/**
 * Exact wire-compatibility coverage for the session envelope family.
 *
 * These tests invoke the built CLI against deterministic repositories, prove
 * the transport is one compact JSON value plus a trailing newline, and then
 * compare normalized bytes without sorting keys or rebuilding the payload.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { toForwardSlash } from "../../src/lib/fs.js";
import { LocusAbsolutePathSchema } from "../../src/lib/locus/schema/limits.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";
import {
  normalizeSessionEnvelope,
  prepareSessionEnvelopeFixture,
  PRIMARY_TOKEN,
  REMOTE_TOKEN,
  WORKTREE_PARENT_TOKEN,
  WORKTREE_TOKEN,
  type SessionEnvelopeFixture,
} from "../helpers/session-envelope-compat.js";
import { git, runArcNoTty } from "./helpers.js";

const GOLDEN_DIR = join(import.meta.dirname, "..", "fixtures", "session-envelope");
const UPDATE_GOLDENS = process.env.UPDATE_SESSION_ENVELOPE_GOLDENS === "1";
const GOLDEN_PATH_ROOTS = [PRIMARY_TOKEN, WORKTREE_PARENT_TOKEN, WORKTREE_TOKEN, REMOTE_TOKEN];

async function expectGolden(name: string, value: unknown): Promise<void> {
  const onWindows = process.platform === "win32";
  const content = `${JSON.stringify(value, (_key, entry: unknown) => {
    if (
      onWindows && typeof entry === "string"
      && GOLDEN_PATH_ROOTS.some((root) => entry.startsWith(`${root}/`) || entry.startsWith(`${root}\\`))
    ) {
      return toForwardSlash(entry);
    }
    return entry;
  })}\n`;
  const path = join(GOLDEN_DIR, name);
  if (UPDATE_GOLDENS) {
    await mkdir(GOLDEN_DIR, { recursive: true });
    await writeFile(path, content);
  }
  const golden = await readFile(path, "utf8");
  expect(content).toBe(onWindows ? golden.replaceAll("\r\n", "\n") : golden);
}

function withoutRoster(report: Record<string, unknown>): Record<string, unknown> {
  const recover = structuredClone(report.recover) as { derivedLocusState: { value: Record<string, unknown> } };
  delete recover.derivedLocusState.value.roster;
  return { ...report, recover };
}

async function capture(
  fixture: SessionEnvelopeFixture,
  args: string[],
): Promise<Record<string, unknown>> {
  const result = await runArcNoTty(args, fixture.cwd);
  expect(result.exitCode, result.stderr).toBe(0);
  const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
  expect(result.stdout).toBe(`${JSON.stringify(parsed)}\n`);
  return normalizeSessionEnvelope(parsed, fixture.normalization) as Record<string, unknown>;
}

describe("session envelope normalization contract", () => {
  let fixture: SessionEnvelopeFixture | undefined;

  afterEach(async () => {
    await fixture?.cleanup();
    fixture = undefined;
  });

  it("keeps every placeholder parseable as the absolute path it stands in for", () => {
    for (const token of GOLDEN_PATH_ROOTS) {
      assertSchemaAccepts(LocusAbsolutePathSchema, token);
    }
  });

  it("orders every fixture root deterministically against the primary", async () => {
    fixture = await prepareSessionEnvelopeFixture("branch-gone");
    const primary = fixture.primary;
    const siblings = fixture.normalization.roots
      .map(([path]) => path)
      .filter((path) => path !== primary);

    expect(siblings.length).toBeGreaterThan(0);
    for (const path of siblings) {
      expect(path.startsWith(primary), path).toBe(true);
    }
  });

  it("keeps randomized SHA-256 generations stable and parseable", () => {
    const normalized = normalizeSessionEnvelope(
      {
        first: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        repeated: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        second: "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
      { roots: [] },
    );

    expect(normalized).toEqual({
      first: `sha256:${"1".padStart(64, "0")}`,
      repeated: `sha256:${"1".padStart(64, "0")}`,
      second: `sha256:${"2".padStart(64, "0")}`,
    });
  });
});

describe("session envelope wire compatibility", () => {
  let fixture: SessionEnvelopeFixture | undefined;

  afterEach(async () => {
    await fixture?.cleanup();
    fixture = undefined;
  });

  it("omits the retired notes keys from config status text", async () => {
    fixture = await prepareSessionEnvelopeFixture("orient");
    const result = await runArcNoTty(["config", "status"], fixture.cwd);
    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.stdout).toContain("session.remote_sync:");
    for (const key of ["user.notes_push", "session.init_pull.notes", "session.init_load.notes"]) {
      expect(result.stdout).not.toContain(key);
    }
  });

  it.each([
    { args: ["config", "status", "--session-init"], configPath: [] },
    { args: ["status", "--session-init"], configPath: ["config", "value"] },
    { args: ["status", "--recover"], configPath: ["config", "value"] },
    { args: ["agenda", "session-init"], configPath: ["residual", "config", "value"] },
  ])("omits the retired notes keys from $args JSON config", async ({ args, configPath }) => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    const normalized = await capture(fixture, [...args, "--json"]);
    expect(normalized).toHaveProperty([...configPath, "settings", "session.remote_sync"]);
    for (const key of ["user.notes_push", "session.init_pull.notes", "session.init_load.notes"]) {
      expect(normalized).not.toHaveProperty([...configPath, "settings", key]);
      expect(normalized).toHaveProperty([...configPath, "defaultsApplied"], expect.not.arrayContaining([key]));
    }
  });

  it("locks the primary Orient/materialization assembly arm", async () => {
    fixture = await prepareSessionEnvelopeFixture("orient");
    const normalized = await capture(
      fixture,
      ["status", "--session-init", "--write-compaction-seed", "--json"],
    );
    expect(normalized).toHaveProperty("roster");
    expect(normalized).toHaveProperty("materializableWorkUnits");
    expect(normalized).toHaveProperty("inFlightComposition");
    expect(normalized).toHaveProperty("compactionSeedWrite");
    await expectGolden("session-init-orient.json", normalized);
  });

  it("locks the linked active-resume arm with cohort and cursor insertions", async () => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    const normalized = await capture(fixture, ["status", "--session-init", "--json"]);
    expect(normalized).toHaveProperty("cohortDocPath");
    expect(normalized).toHaveProperty("taskCursor");
    expect(normalized).not.toHaveProperty("roster");
    await expectGolden("session-init-active-resume.json", normalized);
  });

  it("locks the linked branchless current-husk arm", async () => {
    fixture = await prepareSessionEnvelopeFixture("current-husk");
    const normalized = await capture(fixture, ["status", "--session-init", "--json"]);
    expect(normalized).toHaveProperty("currentHusk");
    await expectGolden("session-init-current-husk.json", normalized);
  });

  it("locks the branch-gone recovery arm", async () => {
    fixture = await prepareSessionEnvelopeFixture("branch-gone");
    const normalized = await capture(fixture, ["status", "--session-init", "--json"]);
    expect(normalized).toHaveProperty("roster");
    expect(normalized).toHaveProperty("recovery");
    await expectGolden("session-init-branch-gone.json", normalized);
  });

  it("locks the real probe-error branch and identity-scoped omissions", async () => {
    fixture = await prepareSessionEnvelopeFixture("identity-missing");
    const normalized = await capture(fixture, ["status", "--session-init", "--json"]);
    expect(normalized.user).toEqual({
      ok: false,
      error: {
        kind: "identity-missing",
        message: "User probe skipped: no identity resolved from `arc.identity` or Git `user.name`. Set one with `git config arc.identity <name>`.",
      },
    });
    for (const key of [
      "retiredSubdirs",
      "errandSweep",
      "inboxState",
      "pausedWork",
      "partialPushMarker",
      "compactionAdvisory",
      "recommendedCombinedPrompt",
    ]) {
      expect(normalized).not.toHaveProperty(key);
    }
    await expectGolden("session-init-identity-missing.json", normalized);
  });

  it("carries the Git name fallback without the identity-absent arm", async () => {
    fixture = await prepareSessionEnvelopeFixture("identity-missing");
    await git(fixture.cwd, ["config", "user.name", "Fallback User"]);
    const normalized = await capture(fixture, ["status", "--session-init", "--json"]);
    expect(normalized.identity).toMatchObject({ identity: "fallback-user" });
    expect(normalized.user).toMatchObject({ ok: true });
  });
});

describe("recovery-audit wire compatibility", () => {
  let fixture: SessionEnvelopeFixture | undefined;

  afterEach(async () => {
    await fixture?.cleanup();
    fixture = undefined;
  });

  async function writeSeed(current: SessionEnvelopeFixture): Promise<void> {
    const result = await runArcNoTty(
      ["status", "--session-init", "--write-compaction-seed", "--json"],
      current.cwd,
    );
    expect(result.exitCode, result.stderr).toBe(0);
  }

  it("locks the complete checkout-derived recovery report", async () => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    await writeSeed(fixture);
    const normalized = await capture(fixture, ["recover", "audit", "--json", "--roster"]);
    expect(normalized.verdict).toMatchObject({
      status: "ready",
      ready: true,
      stopReasons: [],
    });
    await expectGolden("recovery-audit-ready.json", normalized);
    expect(await capture(fixture, ["recover", "audit", "--json"])).toEqual(withoutRoster(normalized));

    const seedPath = join(fixture.cwd, ".arc", "user", "test-user", ".internal", "compaction-seed.json");
    const seed = JSON.parse(await readFile(seedPath, "utf8"));
    seed.locus.extra = { authority: "retired" };
    await writeFile(seedPath, JSON.stringify(seed));

    const reread = await capture(fixture, ["recover", "audit", "--json", "--roster"]);
    await expectGolden("recovery-audit-ready.json", reread);
  });

  it("locks the complete post-seed dirty-path-drift report", async () => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    await writeFile(join(fixture.cwd, "dirty-before-seed.txt"), "work\n");
    await writeSeed(fixture);
    await rm(join(fixture.cwd, "dirty-before-seed.txt"));
    const normalized = await capture(fixture, ["recover", "audit", "--json", "--roster"]);
    expect(normalized.verdict).toMatchObject({
      status: "stop",
      ready: false,
      stopReasons: expect.arrayContaining([
        expect.objectContaining({ kind: "dirty-path-drift" }),
      ]),
    });
    await expectGolden("recovery-audit-dirty-path-drift.json", normalized);
  });

  it("prints a stop page with its retry, then the ready page once the drift is repaired", async () => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    await writeFile(join(fixture.cwd, "dirty-before-seed.txt"), "work\n");
    await writeSeed(fixture);
    await rm(join(fixture.cwd, "dirty-before-seed.txt"));
    const stopped = await runArcNoTty(["recover", "audit"], fixture.cwd);
    expect(stopped.exitCode, stopped.stderr).toBe(0);
    expect(stopped.stdout).toMatch(/^recover-audit: stop\n- dirty-path-drift: /u);
    expect(stopped.stdout).toContain("Recovery stopped: keep any recovery marker in place and resume no project work.");
    expect(stopped.stdout).toContain("Retry: arc recover audit\n");

    await writeFile(join(fixture.cwd, "dirty-before-seed.txt"), "work\n");
    const ready = await runArcNoTty(["recover", "audit"], fixture.cwd);
    expect(ready.exitCode, ready.stderr).toBe(0);
    expect(ready.stdout).toMatch(/^recover-audit: ready\nCheckout: /u);
    expect(ready.stdout).toContain("Resume: process-task-loop for design unit ");
    expect(ready.stdout).not.toContain("Recovery stopped");
    expect(Buffer.byteLength(ready.stdout)).toBeLessThanOrEqual(2048);
  });

  it("explains files dirtied after the seed as work in progress", async () => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    await writeSeed(fixture);
    await writeFile(join(fixture.cwd, "dirty-after-seed.txt"), "drift\n");
    const normalized = await capture(fixture, ["recover", "audit", "--json"]);
    expect(normalized.verdict).toMatchObject({
      status: "ready",
      stopReasons: [],
      explainedDrift: [expect.objectContaining({
        kind: "dirty-path-drift",
        detail: expect.objectContaining({ resolvedPaths: [], addedPaths: ["dirty-after-seed.txt"] }),
      })],
    });
  });

  it("keeps missing and invalid seed stops targeted and machine-readable", async () => {
    fixture = await prepareSessionEnvelopeFixture("active-resume");
    const missing = await capture(fixture, ["recover", "audit", "--json"]);
    expect(missing).toMatchObject({
      verdict: { status: "stop", ready: false, stopReasons: [{ kind: "seed-missing" }] },
    });
    // the seed path joins its tail below the redacted root with the platform's separator
    expect(typeof missing.seedPath === "string" ? toForwardSlash(missing.seedPath) : missing.seedPath)
      .toBe(`${WORKTREE_TOKEN}/.arc/user/test-user/.internal/compaction-seed.json`);

    const seedDir = join(fixture.cwd, ".arc", "user", "test-user", ".internal");
    await mkdir(seedDir, { recursive: true });
    await writeFile(join(seedDir, "compaction-seed.json"), "{not-json\n");
    const invalid = await capture(fixture, ["recover", "audit", "--json"]);
    expect(invalid).toMatchObject({
      verdict: { status: "stop", ready: false, stopReasons: [{ kind: "seed-invalid" }] },
    });
  });
});
