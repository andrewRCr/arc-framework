/**
 * Integration tests for the config-status probe.
 *
 * Builds a synthetic `.arc/system/arc-config.yml` in a temp directory and
 * exercises the real `runConfigStatus` / `runConfigSessionInitStatus`
 * against it — covering full settings readback, session-init narrowing,
 * defaults fallback on missing keys, and hooks.* exclusion.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { assertSchemaAccepts, assertSchemaRefuses } from "../helpers/schema-assertion.js";
import { scriptGitExec } from "../helpers/git-exec-fake.js";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  runConfigSessionInitStatus,
  runConfigStatus,
} from "../../src/commands/config.js";
import { ConfigSessionInitResultSchema } from "../../src/commands/config/status.js";
import { resolveAllSettings } from "../../src/lib/config/resolved-settings.js";
import { readConfigSettings } from "../../src/lib/config/status-reader.js";
import { validateConfigFile } from "../../src/commands/config/validate.js";
import { runCli } from "../helpers/run-cli.js";
import type { ConfigSessionInitSettings } from "../../src/commands/config.js";

const noGitConfigExec = scriptGitExec([{
  match: { prefix: ["config", "--get"] },
  responses: [{ failure: { exitCode: 1 } }],
}]).exec;
const SESSION_INIT_SCOPED_KEYS = [
  "branch.protection",
  "commit.context_footer",
  "commit.format",
  "commit.interlock",
  "pm.mode",
  "push.interlock",
  "session.init_pull.base",
  "session.init_pull.worktree",
  "session.remote_sync",
] as const satisfies ReadonlyArray<keyof ConfigSessionInitSettings>;

interface Fixture {
  root: string;
  configPath: string;
}

async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "arc-config-probe-"));
  const configDir = join(root, ".arc", "system");
  await mkdir(configDir, { recursive: true });
  return { root, configPath: join(configDir, "arc-config.yml") };
}

describe("runConfigStatus — full mode", () => {
  let fixture: Fixture;
  beforeEach(async () => {
    fixture = await createFixture();
  });
  afterEach(async () => {
    await rm(fixture.root, { recursive: true, force: true });
  });

  it.each([
    ["review.unknown_sources", "[project-reviewer]"],
    ["review.unknown_limit", "4"],
  ])("warns about the unknown %s key and ignores its value", async (key, value) => {
    await writeFile(fixture.configPath, `${key}: ${value}\n`);

    const validation = await validateConfigFile({ readPath: fixture.configPath, displayPath: "arc-config.yml" });
    expect.soft(validation.lines).toContain(`WARN  Unknown key: '${key}' (possible typo?)`);
    expect(validation.errors).toBe(0);
    expect((await readConfigSettings(fixture.root)).settings).not.toHaveProperty([key]);
  });

  it("lists the supported review settings in config status", async () => {
    await writeFile(fixture.configPath, "review.standard_sources: [delegated-agent]\n");

    const result = await runCli(["config", "status", "--json"], { cwd: fixture.root });
    expect(result.exitCode, result.stderr).toBe(0);
    const status = JSON.parse(result.stdout) as Awaited<ReturnType<typeof runConfigStatus>>;
    expect(Object.keys(status.settings).filter(key => key.startsWith("review.")).sort()).toEqual([
      "review.checks_await_initial_poll_interval_seconds",
      "review.checks_await_timeout_seconds",
      "review.hosted_await_attention_after_minutes",
      "review.hosted_await_initial_poll_interval_seconds",
      "review.hosted_await_timeout_seconds",
      "review.standard_max_passes",
      "review.standard_sources",
    ]);
    expect(status.settings["review.standard_sources"]).toBe("[delegated-agent]");
    expect(status.defaultsApplied).toContain("review.standard_max_passes");
  });

  it("defaults standard review to delegated-agent when the key is absent", async () => {
    await writeFile(fixture.configPath, "branch.base: main\n");

    const result = await runCli(["config", "status", "--json"], { cwd: fixture.root });
    expect(result.exitCode, result.stderr).toBe(0);
    const status = JSON.parse(result.stdout) as Awaited<ReturnType<typeof runConfigStatus>>;
    expect(status.settings["review.standard_sources"]).toBe("[delegated-agent]");
    expect(status.defaultsApplied).toContain("review.standard_sources");
  });

  it("preserves an explicitly empty standard review source list", async () => {
    await writeFile(fixture.configPath, "review.standard_sources: []\n");

    const result = await runCli(["config", "status", "--json"], { cwd: fixture.root });
    expect(result.exitCode, result.stderr).toBe(0);
    const status = JSON.parse(result.stdout) as Awaited<ReturnType<typeof runConfigStatus>>;
    expect(status.settings["review.standard_sources"]).toBe("[]");
    expect(status.defaultsApplied).not.toContain("review.standard_sources");
  });

  it("returns full settings when arc-config.yml contains every key", async () => {
    const content = [
      "branch.base: main",
      "branch.protection: full",
      "commit.format: conventional",
      "commit.context_footer: required",
      "commit.custom_pattern:",
      "commit.context_pattern:",
      "merge.strategy: merge",
      "platform.type: github",
      "review.standard_sources: [delegated-agent]",
      "changeset.advisory_threshold_lines: 5000",
      "changeset.advisory_threshold_files: 150",
      "pm.mode: arc-in-git",
      "team.mode: false",
      "session.remote_sync: enabled",
      "session.init_pull.worktree: prompt",
      "archive.cadence: manual",
    ].join("\n");
    await writeFile(fixture.configPath, content);

    const result = await runConfigStatus({ cwd: fixture.root });
    expect(result.mode).toBe("full");
    expect(result.settings["pm.mode"]).toBe("arc-in-git");
    expect(result.settings["branch.protection"]).toBe("full");
    expect(result.settings["review.standard_sources"]).toBe("[delegated-agent]");
    expect(result.settings["changeset.advisory_threshold_lines"]).toBe("5000");
    expect(result.settings["changeset.advisory_threshold_files"]).toBe("150");
    expect(result.settings["session.init_pull.worktree"]).toBe("prompt");
    expect(result.settings["archive.cadence"]).toBe("manual");
    expect(result.warnings).toHaveLength(0);
    // Empty values in the file fall through to defaults per shell-aligned parser behavior.
    expect(result.defaultsApplied).toContain("commit.custom_pattern");
    expect(result.defaultsApplied).toContain("commit.context_pattern");
  });

  it("falls back to defaults when arc-config.yml is missing", async () => {
    const result = await runConfigStatus({ cwd: fixture.root });
    expect(result.mode).toBe("full");
    expect(result.settings["pm.mode"]).toBe("none");
    expect(result.settings["branch.protection"]).toBe("partial");
    expect(result.settings["archive.cadence"]).toBe("with-integration");
    expect(result.settings["changeset.advisory_threshold_lines"]).toBe("0");
    expect(result.settings["changeset.advisory_threshold_files"]).toBe("0");
    expect(result.defaultsApplied.length).toBeGreaterThan(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("arc-config.yml");
  });

  it("excludes hooks.* keys from the settings map", async () => {
    await writeFile(
      fixture.configPath,
      [
        "pm.mode: arc-in-git",
        "hooks.pre_commit: enabled",
        "hooks.commit_msg: disabled",
        "hooks.pre_push: disabled",
        "hooks.meta_ref_patterns: '[Tt]ask [0-9]+'",
      ].join("\n"),
    );
    const result = await runConfigStatus({ cwd: fixture.root });
    const keys = Object.keys(result.settings) as string[];
    for (const key of keys) {
      expect(key.startsWith("hooks.")).toBe(false);
    }
    expect(result.settings["pm.mode"]).toBe("arc-in-git");
  });
});

describe("runConfigSessionInitStatus — init-gating subset", () => {
  let fixture: Fixture;
  beforeEach(async () => {
    fixture = await createFixture();
  });
  afterEach(async () => {
    await rm(fixture.root, { recursive: true, force: true });
  });

  it(`returns only the ${SESSION_INIT_SCOPED_KEYS.length} init-gating keys with yaml values when no git-config override is set`, async () => {
    await writeFile(
      fixture.configPath,
      [
        "pm.mode: arc-in-git",
        "branch.base: main",
        "branch.protection: full",
        "commit.format: conventional",
        "commit.context_footer: required",
        "session.remote_sync: disabled",
        "session.init_pull.worktree: manual",
      ].join("\n"),
    );
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root,
      exec: noGitConfigExec,
    });
    expect(result.mode).toBe("session-init");
    const keys = Object.keys(result.settings).sort();
    expect(keys).toEqual([...SESSION_INIT_SCOPED_KEYS].sort());
    expect(result.settings["session.remote_sync"]).toBe("disabled");
    expect(result.settings["pm.mode"]).toBe("arc-in-git");
    expect(result.settings["session.init_pull.worktree"]).toBe("manual");
    assertSchemaAccepts(ConfigSessionInitResultSchema, result);
  });

  it("falls back to documented defaults when arc-config.yml is missing", async () => {
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root,
      exec: noGitConfigExec,
    });
    expect(result.settings["session.remote_sync"]).toBe("enabled");
    expect(result.settings["session.init_pull.worktree"]).toBe("prompt");
    expect(result.settings["pm.mode"]).toBe("none");
    expect(result.settings["branch.protection"]).toBe("partial");
    expect(result.defaultsApplied).toContain("session.remote_sync");
    expect(result.defaultsApplied).toContain("session.init_pull.worktree");
    expect(result.warnings).toHaveLength(1);
    assertSchemaAccepts(ConfigSessionInitResultSchema, result);
  });

  it("reports only scoped keys in defaultsApplied when others are missing", async () => {
    await writeFile(
      fixture.configPath,
      [
        "pm.mode: arc-in-git",
        "branch.protection: full",
        "commit.format: conventional",
        "commit.context_footer: required",
        "session.remote_sync: enabled",
        "session.init_pull.worktree: prompt",
        "session.init_pull.base: prompt",
      ].join("\n"),
    );
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root,
      exec: noGitConfigExec,
    });
    // Non-scoped keys may be defaulted under the hood, but scoped defaults list excludes them.
    expect(result.defaultsApplied).toHaveLength(0);
    for (const key of result.defaultsApplied) {
      expect(SESSION_INIT_SCOPED_KEYS).toContain(key as keyof ConfigSessionInitSettings);
    }
  });

  it("propagates init_pull validation errors through the session-init envelope", async () => {
    await writeFile(
      fixture.configPath,
      [
        "pm.mode: arc-in-git",
        "session.init_pull.worktree: always",
      ].join("\n"),
    );
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root,
      exec: noGitConfigExec,
    });
    expect(result.settings["session.init_pull.worktree"]).toBe("prompt");
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.some((e) => e.includes("session.init_pull.worktree"))).toBe(true);
  });

  it("refuses the catalog's empty-string arm at the session-init root", async () => {
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root, exec: noGitConfigExec,
    });
    expect(() => ConfigSessionInitResultSchema.parse({
      ...result,
      settings: { ...result.settings, "session.remote_sync": "" },
    })).toThrow(/session.remote_sync/u);
  });

  it("surfaces a misconfigured pass-through value at its setting key", async () => {
    const resolvedSettings = await resolveAllSettings({
      cwd: fixture.root, exec: noGitConfigExec,
    });
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root,
      resolvedSettings: {
        ...resolvedSettings,
        settings: { ...resolvedSettings.settings, "session.remote_sync": "sometimes" },
      },
    });
    expect(result.settings["session.remote_sync"]).toBe("sometimes");
    expect(() => ConfigSessionInitResultSchema.parse(result)).toThrow(/session.remote_sync/u);
  });

  it("names undeclared config fields at both strict object levels", async () => {
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root, exec: noGitConfigExec,
    });
    expect(() => ConfigSessionInitResultSchema.parse({ ...result, unexpected: true })).toThrow(/unexpected/u);
    expect(() => ConfigSessionInitResultSchema.parse({
      ...result,
      settings: { ...result.settings, unexpected: true },
    })).toThrow(/unexpected/u);
  });

  it.each([
    ["session.remote_sync", "sometimes"],
    ["session.init_pull.worktree", "always"],
    ["session.init_pull.base", "invalid"],
    ["branch.protection", "none"],
    ["pm.mode", "builtin"],
    ["commit.format", "unknown"],
    ["commit.context_footer", "optional"],
    ["commit.interlock", "on-commit"],
    ["push.interlock", "on-handoff"],
  ])("rejects an invalid value for %s", async (key, value) => {
    const result = await runConfigSessionInitStatus({
      cwd: fixture.root, exec: noGitConfigExec,
    });
    assertSchemaRefuses(ConfigSessionInitResultSchema, {
      ...result, settings: { ...result.settings, [key]: value },
    });
  });

});
