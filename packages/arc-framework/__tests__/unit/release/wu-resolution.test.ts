/**
 * Unit tests for the active-WU resolver consumed by the release commit
 * and push handlers.
 *
 * Composes `readActiveMetaCandidates` from the active-meta reader;
 * accepts any `**State:**` value and distinguishes a single resolved WU,
 * a zero-candidate `none` result (no active WU), and multi-candidate
 * `ambiguous` (carrying a disambiguation hint).
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { resolveActiveWu, resolveOriginatingMetaPath } from "../../../src/lib/release/wu-resolution.js";
import { inRepoStoreAt } from "../../helpers/store/in-repo-ports.js";

interface Fixture {
  root: string;
  activeDir: string;
}

async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "arc-wu-resolution-"));
  const activeDir = join(root, ".arc", "active");
  await mkdir(activeDir, { recursive: true });
  return { root, activeDir };
}

function statusBody(state: string): string {
  return [
    "# Metadata: Sample",
    "",
    "| **State** | **Owner** | **Branch** | **Class** | **Priority** |",
    "| --------- | --------- | ---------- | --------- | ------------ |",
    `| ${state} | — | technical/sample | — | — |`,
    "",
    "- **Task List:** `tasks-sample.md`",
    "",
    "---",
    "",
  ].join("\n");
}

async function writeMetaCandidate(
  activeDir: string,
  name: string,
  state: string,
): Promise<void> {
  await writeFile(join(activeDir, `meta-${name}.md`), statusBody(state));
}

// Each case writes active meta files, which only the in-repo implementation reads; the store arm has its own suite.
describe("resolveActiveWu — single full-layout candidate", () => {
  let fixture: Fixture;
  beforeEach(async () => { fixture = await createFixture(); });
  afterEach(async () => { await rm(fixture.root, { recursive: true, force: true }); });

  it("resolves with name parsed from the meta-*.md filename at the flat root", async () => {
    await writeMetaCandidate(fixture.activeDir, "foo", "Active");
    await writeFile(join(fixture.activeDir, "status.md"), statusBody("Active"));

    const result = await resolveActiveWu({ cwd: fixture.root, store: inRepoStoreAt(fixture.root) });

    expect(result).toEqual({
      status: "resolved",
      path: ".arc/active/meta-foo.md",
      name: "foo",
      branch: "technical/sample",
    });
  });

  it.each([
    ["Planning"],
    ["Active"],
    ["Integrating"],
    ["Shipped"],
    ["Paused (2026-04-12)"],
  ])("resolves regardless of **State:** value (%s)", async (state) => {
    await writeMetaCandidate(fixture.activeDir, "bar", state);

    const result = await resolveActiveWu({ cwd: fixture.root, store: inRepoStoreAt(fixture.root) });

    expect(result).toMatchObject({ status: "resolved", name: "bar" });
  });
});

describe("resolveActiveWu — zero-candidate and ambiguous outcomes", () => {
  let fixture: Fixture;
  beforeEach(async () => { fixture = await createFixture(); });
  afterEach(async () => { await rm(fixture.root, { recursive: true, force: true }); });

  it("reports `none` (no hint) when .arc/active/ exists but holds no candidates", async () => {
    const result = await resolveActiveWu({ cwd: fixture.root, store: inRepoStoreAt(fixture.root) });

    expect(result).toEqual({ status: "none" });
  });

  it("reports `none` when .arc/active/ does not exist at all", async () => {
    await rm(fixture.activeDir, { recursive: true, force: true });

    const result = await resolveActiveWu({ cwd: fixture.root, store: inRepoStoreAt(fixture.root) });

    expect(result.status).toBe("none");
  });

  it("reports `ambiguous` with a disambiguation hint when multiple candidates resolve", async () => {
    await writeMetaCandidate(fixture.activeDir, "foo", "Active");
    await writeFile(join(fixture.activeDir, "status.md"), statusBody("Active"));
    await writeMetaCandidate(fixture.activeDir, "bar", "Planning");

    const result = await resolveActiveWu({ cwd: fixture.root, store: inRepoStoreAt(fixture.root) });

    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") {
      expect(result.hint).toMatch(/disambiguat/i);
    }
  });
});

describe("resolveActiveWu — unrelated status file", () => {
  let fixture: Fixture;
  beforeEach(async () => { fixture = await createFixture(); });
  afterEach(async () => { await rm(fixture.root, { recursive: true, force: true }); });

  it("reports none when only status.md exists", async () => {
    await writeFile(join(fixture.activeDir, "status.md"), statusBody("Active"));

    const result = await resolveActiveWu({ cwd: fixture.root, store: inRepoStoreAt(fixture.root) });

    expect(result).toEqual({ status: "none" });
  });
});

describe("resolveOriginatingMetaPath", () => {
  let fixture: Fixture;
  beforeEach(async () => { fixture = await createFixture(); });
  afterEach(async () => { await rm(fixture.root, { recursive: true, force: true }); });

  it("returns the active WU meta path when exactly one active meta resolves", async () => {
    await writeMetaCandidate(fixture.activeDir, "self", "Active");

    await expect(resolveOriginatingMetaPath(fixture.root, inRepoStoreAt(fixture.root)))
      .resolves.toBe(".arc/active/meta-self.md");
  });

  it("returns undefined when no active WU resolves", async () => {
    await expect(resolveOriginatingMetaPath(fixture.root, inRepoStoreAt(fixture.root)))
      .resolves.toBeUndefined();
  });
});
