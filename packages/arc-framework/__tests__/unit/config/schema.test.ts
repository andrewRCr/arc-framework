import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";
import { describe, expect, it } from "vitest";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../helpers/schema-assertion.js";
import { validateConfigFile } from "../../../src/commands/config/validate.js";

import {
  ArcConfigSchema,
  ARC_CONFIG_FIELDS,
  ConfigSettingsSchema,
  HarnessDirectorySchema,
  RawArcConfigSchema,
} from "../../../src/lib/config/schema.js";

function field(key: string) {
  const descriptor = ARC_CONFIG_FIELDS.find((candidate) => candidate.key === key);
  if (descriptor === undefined) throw new Error(`missing config field: ${key}`);
  return descriptor;
}

describe("ARC config field catalog", () => {
  it("defaults the active layout to nested and accepts only its two documented layouts", async () => {
    const validate = (content: string) => validateConfigFile({ readPath: "selected.yml", displayPath: "selected.yml",
      readFile: async () => content });
    expect((await validate("")).lines).toContain("PASS  layout.active: [absent, default: nested]");
    expect(field("layout.active").defaultValue).toBe("nested");
    for (const value of ["nested", "flat"]) {
      assertSchemaAccepts(field("layout.active").schema, value);
      const result = await validate(`layout.active: ${value}\n`);
      expect(result.exitCode).toBe(0);
      expect(result.lines).toContain(`PASS  layout.active: ${value}`);
    }
    assertSchemaRefuses(field("layout.active").schema, "unknown");
    const invalid = await validate("layout.active: unknown\n");
    expect(invalid.exitCode).toBe(2);
    expect(invalid.lines).toContain("ERROR layout.active: 'unknown' is not valid (expected: nested flat)");
  });

  it("defaults design tracking to none and validates both export choices", async () => {
    expect(field("storage.track_design_docs").defaultValue).toBe("none");
    for (const value of ["specs", "none"]) {
      assertSchemaAccepts(field("storage.track_design_docs").schema, value);
      const result = await validateConfigFile({ readPath: "selected.yml", displayPath: "selected.yml",
        readFile: async () => `storage.track_design_docs: ${value}\n` });
      expect(result.errors).toBe(0);
      expect(result.lines).toContain(`PASS  storage.track_design_docs: ${value}`);
    }
    assertSchemaRefuses(field("storage.track_design_docs").schema, "drafts");
  });

  it("defaults the autonomy ceiling to merge-ready and reports a value outside its two as an error", async () => {
    const validate = (content: string) => validateConfigFile({ readPath: "selected.yml", displayPath: "selected.yml",
      readFile: async () => content });
    expect((await validate("")).lines).toContain("PASS  autonomy.ceiling: [absent, default: merge-ready]");
    for (const value of ["task", "merge-ready"]) {
      const result = await validate(`autonomy.ceiling: ${value}\n`);
      expect(result.exitCode).toBe(0);
      expect(result.lines).toContain(`PASS  autonomy.ceiling: ${value}`);
    }
    const invalid = await validate("autonomy.ceiling: hands-off\n");
    expect(invalid.exitCode).toBe(2);
    expect(invalid.lines).toContain("ERROR autonomy.ceiling: 'hands-off' is not valid (expected: task merge-ready)");
  });

  it("does not retain the former review-owned threshold keys", () => {
    const keys = ARC_CONFIG_FIELDS.map(({ key }) => key);
    expect(keys).not.toContain("review.chunking_threshold_lines");
    expect(keys).not.toContain("review.chunking_threshold_files");
  });

  it("accepts every enum and boolean token while rejecting neighboring values", () => {
    const domains: Record<string, readonly string[]> = {
      "branch.protection": ["partial", "full"],
      "commit.format": ["conventional", "custom", "any"],
      "commit.context_footer": ["required", "recommended", "custom", "disabled"],
      "merge.strategy": ["merge", "rebase", "squash"],
      "merge.lock": ["draft", "none"],
      "hooks.pre_commit": ["enabled", "disabled"],
      "hooks.commit_msg": ["enabled", "disabled"],
      "hooks.pre_push": ["enabled", "disabled"],
      "platform.type": ["github", "gitlab", "bitbucket", "azure-devops"],
      "autonomy.ceiling": ["task", "merge-ready"],
      "pm.mode": ["none", "arc-in-git", "external"],
      "team.mode": ["false", "true"],
      "session.remote_sync": ["enabled", "disabled"],
      "session.init_pull.worktree": ["manual", "prompt"],
      "session.init_pull.base": ["manual", "prompt", "always"],
      "sync.auto_pull": ["false", "true"],
      "archive.cadence": ["with-integration", "manual"],
      "storage.track_design_docs": ["none", "specs"],
      "layout.active": ["nested", "flat"],
    };

    for (const [key, values] of Object.entries(domains)) {
      for (const value of values) assertSchemaAccepts(field(key).schema, value);
      assertSchemaRefuses(field(key).schema, "neighboring-value");
    }
  });

  it("accepts exact positive safe-integer domains, including compatible leading zeros", () => {
    const minima: Record<string, number> = {
      "hooks.subject_max_length": 10,
      "hooks.body_max_lines": 1,
      "hooks.body_max_line_length": 1,
      "review.standard_max_passes": 1,
      "review.hosted_await_attention_after_minutes": 1,
      "inbox.remind_after_days": 1,
      "integration.stale_after_days": 1,
    };

    for (const [key, minimum] of Object.entries(minima)) {
      const schema = field(key).schema;
      for (const value of [
        String(minimum),
        `000${String(minimum)}`,
        "9000000000000000",
        "9007199254740989",
        String(Number.MAX_SAFE_INTEGER),
      ]) {
        assertSchemaAccepts(schema, value);
      }
      for (const value of ["", "+1", "-1", "1.0", "0x10", String(minimum - 1), "9007199254740992"]) {
        assertSchemaRefuses(schema, value);
      }
    }
  });

  it.each([
    ["hosted", "review.hosted_await_timeout_seconds", "review.hosted_await_initial_poll_interval_seconds"],
    ["required-check", "review.checks_await_timeout_seconds", "review.checks_await_initial_poll_interval_seconds"],
  ] as const)("bounds %s await call timing to the runtime timer contract", (_wait, timeoutKey, pollKey) => {
    const timeout = field(timeoutKey).schema;
    const poll = field(pollKey).schema;
    assertSchemaAccepts(timeout, "1");
    assertSchemaAccepts(timeout, "1800");
    assertSchemaRefuses(timeout, "1801");
    assertSchemaAccepts(poll, "1");
    assertSchemaAccepts(poll, "60");
    assertSchemaRefuses(poll, "61");
  });

  it("accepts exact unsigned safe-integer domains, including all-zero strings", () => {
    for (const key of ["changeset.advisory_threshold_lines", "changeset.advisory_threshold_files"]) {
      const schema = field(key).schema;
      for (const value of [
        "0",
        "00",
        "0000",
        "1",
        "0001",
        "9000000000000000",
        "9007199254740989",
        String(Number.MAX_SAFE_INTEGER),
      ]) {
        assertSchemaAccepts(schema, value);
      }
      for (const value of ["", "+0", "-0", "1.0", "0x10", "9007199254740992"]) {
        assertSchemaRefuses(schema, value);
      }
    }
  });

  it("preserves open string and harness-directory domains without compiling pattern contents", () => {
    const openValues: Record<string, readonly string[]> = {
      "branch.base": ["main", "feature/topic", "not a validated git ref"],
      "worktree.location_template": ["../{repo}.{name}", "{branch}", "literal path"],
      "worktree.post_create": ["", "npm run setup && echo ready"],
      "worktree.harness_dirs": ["", ".claude, .codex", "adapter-validates-this-later"],
      "commit.custom_pattern": ["", "[", "(?<name>.+)"],
      "commit.context_pattern": ["", "[", "^Context:"],
      "hooks.skip_extensions": ["", "[", "md|txt"],
      "hooks.test_patterns": ["", "[", "__tests__/"],
      "hooks.strict_meta_ref_patterns": ["", "[", "PRD R[0-9]+"],
      "hooks.meta_ref_patterns": ["", "[", "[Tt]ask"],
    };

    for (const [key, values] of Object.entries(openValues)) {
      for (const value of values) assertSchemaAccepts(field(key).schema, value);
    }
    assertSchemaRefuses(field("worktree.location_template").schema, "");

    for (const value of [".claude", "custom-harness", "name with spaces"]) {
      assertSchemaAccepts(HarnessDirectorySchema, value);
    }
    for (const value of ["", ".", "..", ".git", ".ARC", "nested/name", "nested\\name"]) {
      assertSchemaRefuses(HarnessDirectorySchema, value);
    }
  });

  it("owns the exact standard review-source authoring domain", () => {
    const standard = field("review.standard_sources").schema;
    for (const value of [
      "[]",
      "[coderabbit-pr]",
      "[coderabbit-pr, codex-pr, delegated-agent]",
      "[,codex-pr,,]",
    ]) {
      assertSchemaAccepts(standard, value);
    }
    for (const value of [
      "",
      "coderabbit-pr",
      "[project-reviewer]",
      "[codex-pr",
      "codex-pr]",
    ]) {
      assertSchemaRefuses(standard, value);
    }
  });

  it("classifies quoted-empty values per key and rejects them for invalid leaves", () => {
    const unset = new Set([
      "worktree.post_create",
      "worktree.harness_dirs",
      "storage.backing_repository",
      "commit.custom_pattern",
      "commit.context_pattern",
      "hooks.skip_extensions",
      "hooks.test_patterns",
      "hooks.strict_meta_ref_patterns",
      "hooks.meta_ref_patterns",
    ]);
    const invalid = new Set([
      "worktree.location_template",
      "hooks.subject_max_length",
      "hooks.body_max_lines",
      "hooks.body_max_line_length",
      "inbox.remind_after_days",
      "inbox.review_after_days",
      "inbox.areas",
      "inbound.retriage_after_entries",
      "inbound.retriage_after_days",
      "pause.review_after_days",
      "integration.stale_after_days",
      "review.standard_max_passes",
      "review.hosted_await_timeout_seconds",
      "review.hosted_await_initial_poll_interval_seconds",
      "review.hosted_await_attention_after_minutes",
      "review.checks_await_timeout_seconds",
      "review.checks_await_initial_poll_interval_seconds",
      "review.standard_sources",
      "changeset.advisory_threshold_lines",
      "changeset.advisory_threshold_files",
    ]);

    for (const descriptor of ARC_CONFIG_FIELDS) {
      const expected = invalid.has(descriptor.key) ? "invalid" : unset.has(descriptor.key) ? "unset" : "default";
      expect(descriptor.quotedEmpty, descriptor.key).toBe(expected);
      if (expected === "invalid") {
        assertSchemaRefuses(descriptor.schema, "");
      } else {
        assertSchemaAccepts(descriptor.schema, "");
      }
    }
  });

  it("declares every active key and documented omission default exactly once", () => {
    const expected = [
      ["branch.base", "main"],
      ["branch.protection", "partial"],
      ["worktree.location_template", "../{repo}.{name}"],
      ["worktree.post_create", ""],
      ["worktree.harness_dirs", ".claude,.codex,.gemini,.opencode"],
      ["storage.backing_repository", ""],
      ["commit.format", "conventional"],
      ["commit.context_footer", "required"],
      ["commit.custom_pattern", ""],
      ["commit.context_pattern", ""],
      ["merge.strategy", "merge"],
      ["merge.lock", "none"],
      ["hooks.pre_commit", "enabled"],
      ["hooks.commit_msg", "enabled"],
      ["hooks.pre_push", "enabled"],
      ["hooks.skip_extensions", "md|yml|yaml|json|toml|txt|csv|lock|conf|cfg|ini|env|license|makefile"],
      ["hooks.test_patterns", "__tests__/|\\.test\\.|\\.spec\\.|/test/|/tests/"],
      [
        "hooks.strict_meta_ref_patterns",
        "PRD " + "R[0-9]+|(^|[^._a-zA-Z0-9])[RB][0-9]+\\b|" + String.fromCodePoint(0xa7) + " ",
      ],
      [
        "hooks.meta_ref_patterns",
        "[Tt]ask [0-9]+\\.[0-9]+|[Pp]hase [0-9]+|\\.arc/|"
          + "(^|[^-._a-zA-Z0-9])(tasks|plan|prd|status|notes|atomic)-[a-z][a-z0-9-]+\\.md",
      ],
      ["hooks.subject_max_length", "72"],
      ["hooks.body_max_lines", "100"],
      ["hooks.body_max_line_length", "100"],
      ["platform.type", "github"],
      ["review.standard_sources", "[delegated-agent]"],
      ["review.standard_max_passes", "2"],
      ["review.hosted_await_timeout_seconds", "120"],
      ["review.hosted_await_initial_poll_interval_seconds", "15"],
      ["review.hosted_await_attention_after_minutes", "15"],
      ["review.checks_await_timeout_seconds", "300"],
      ["review.checks_await_initial_poll_interval_seconds", "5"],
      ["changeset.advisory_threshold_lines", "0"],
      ["changeset.advisory_threshold_files", "0"],
      ["autonomy.ceiling", "merge-ready"],
      ["pm.mode", "none"],
      ["team.mode", "false"],
      ["session.remote_sync", "enabled"],
      ["session.init_pull.worktree", "prompt"],
      ["session.init_pull.base", "prompt"],
      ["sync.auto_pull", "false"],
      ["archive.cadence", "with-integration"],
      ["storage.track_design_docs", "none"],
      ["layout.active", "nested"],
      ["inbox.remind_after_days", "1"],
      ["inbox.review_after_days", "90"],
      ["inbox.areas", "[]"],
      ["inbound.retriage_after_entries", "10"],
      ["inbound.retriage_after_days", "30"],
      ["pause.review_after_days", "14"],
      ["integration.stale_after_days", "2"],
    ];

    expect(ARC_CONFIG_FIELDS.map(({ key, defaultValue }) => [key, defaultValue])).toEqual(expected);
    expect(new Set(ARC_CONFIG_FIELDS.map(({ key }) => key))).toHaveLength(ARC_CONFIG_FIELDS.length);
  });

  it("ships delegated-agent in the standard review source list", async () => {
    const shipped = resolve(dirname(fileURLToPath(import.meta.url)), "../../../arc/system/arc-config.yml");
    const config = await readFile(shipped, "utf8");
    expect(config.split(/\r?\n/u).find(line => line.startsWith("review.standard_sources:")))
      .toBe("review.standard_sources: [delegated-agent]");
  });

  it("reports the meta-reference pattern defaults the pre-commit hook falls back to and the shipped config sets", async () => {
    const shipped = resolve(dirname(fileURLToPath(import.meta.url)), "../../../arc/system");
    const hook = await readFile(join(shipped, ".internal/githooks/pre-commit"), "utf8");
    const config = await readFile(join(shipped, "arc-config.yml"), "utf8");

    for (const key of ["hooks.strict_meta_ref_patterns", "hooks.meta_ref_patterns"]) {
      const name = key.replaceAll(".", "\\.");
      const fallback = new RegExp(`arc_config_get "${name}" "([^"]*)"`, "u").exec(hook)?.[1];
      const configured = new RegExp(`^${name}: '([^']*)'$`, "mu").exec(config)?.[1];
      expect(fallback, key).toBe(field(key).defaultValue);
      expect(configured, key).toBe(field(key).defaultValue);
    }
  });

  it("keeps every catalog leaf structurally projectable", () => {
    for (const descriptor of ARC_CONFIG_FIELDS) {
      expect(() => z.toJSONSchema(descriptor.schema), descriptor.key).not.toThrow();
    }
    expect(() => z.toJSONSchema(HarnessDirectorySchema)).not.toThrow();
  });
});

describe("ARC config record schemas", () => {
  it("accepts omission-as-default and every valid catalog domain", () => {
    expect(ArcConfigSchema.parse({})).toEqual({});
    const defaults = Object.fromEntries(
      ARC_CONFIG_FIELDS.map(({ key, defaultValue }) => [key, defaultValue]),
    );
    expect(ArcConfigSchema.parse(defaults)).toEqual(defaults);
    expect(RawArcConfigSchema.parse(defaults)).toEqual(defaults);

    const completed = Object.fromEntries(
      ARC_CONFIG_FIELDS
        .filter(({ key }) => !key.startsWith("hooks."))
        .map(({ key, defaultValue }) => [key, defaultValue]),
    );
    expect(ConfigSettingsSchema.parse(completed)).toEqual(completed);
  });

  it("accepts quoted empty only for default and unset fields", () => {
    for (const descriptor of ARC_CONFIG_FIELDS) {
      if (descriptor.quotedEmpty === "invalid") {
        assertSchemaRefuses(ArcConfigSchema, { [descriptor.key]: "" });
      } else {
        assertSchemaAccepts(ArcConfigSchema, { [descriptor.key]: "" });
      }
    }
  });

  it("preserves matching unknown string keys and rejects names outside the authoring grammar", () => {
    const accepted = {
      future: "value",
      "future.key": "value",
      "future..key.": "value",
    };
    expect(ArcConfigSchema.parse(accepted)).toEqual(accepted);

    for (const key of ["Upper.key", "1future", "_future", "a", "future-key"]) {
      assertSchemaRefuses(ArcConfigSchema, { [key]: "value" });
    }
  });

  it("rejects invalid records while keeping the completed projection limited to string shape", () => {
    assertSchemaRefuses(ArcConfigSchema, { "branch.protection": "sometimes" });
    assertSchemaRefuses(ArcConfigSchema, { future: 1 });
    assertSchemaRefuses(RawArcConfigSchema, { future: 1 });

    const completed = Object.fromEntries(
      ARC_CONFIG_FIELDS
        .filter(({ key }) => !key.startsWith("hooks."))
        .map(({ key, defaultValue }) => [key, defaultValue]),
    );
    assertSchemaAccepts(ConfigSettingsSchema, { ...completed, "branch.protection": "tolerated-raw" });
    const incomplete = { ...completed };
    delete incomplete["branch.base"];
    assertSchemaRefuses(ConfigSettingsSchema, incomplete);
    assertSchemaRefuses(ConfigSettingsSchema, { ...completed, future: "value" });
  });

  it("projects the authorable schema without transforms or refinements", () => {
    expect(() => z.toJSONSchema(ArcConfigSchema)).not.toThrow();
  });
});
