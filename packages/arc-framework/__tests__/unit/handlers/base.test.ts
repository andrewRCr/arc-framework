/** Local base command typed adapter behavior. */

import { describe, expect, it, vi } from "vitest";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";

import { baseSyncFailureText, handleBaseMerge } from "../../../src/handlers/base.js";
import { BaseMergeResultSchema } from "../../../src/scripts/base/merge.js";

const oid = "a".repeat(40);
const headOid = "b".repeat(40);

describe("base sync failure text", () => {
  // the reason carries ARC's hint where it has one, so the setting to change comes before the command to run
  const detail = "core.longpaths is false for this repository; set it to true";

  it("gives the reason a temporary worktree stayed before the command that removes it", () => {
    expect(baseSyncFailureText({ status: "cleanup-required", base: "main", baseUpdated: true, to: oid,
      worktreePath: "/tmp/base", detail })).toBe(
      "Local base `main` was updated, but the temporary worktree at `/tmp/base` could not be removed.\n"
      + `${detail}\nResolve that, then remove it with \`git worktree remove --force --force /tmp/base\`.`);
  });

  it("gives the reason a base moved while Git was creating its worktree", () => {
    expect(baseSyncFailureText({ status: "refused", reason: "base-moved", base: "main", detail })).toBe(
      `Local base \`main\` moved during synchronization; retry from fresh state.\n${detail}`);
  });

  it("gives the reason an update failed", () => {
    expect(baseSyncFailureText({ status: "refused", reason: "update-failed", base: "main", detail })).toBe(
      `Git refused the fast-forward of \`main\`; inspect the base worktree and retry.\n${detail}`);
  });
});

describe("base merge handler", () => {
  it("carries the checkpoint Candidate head through the typed command contract", async () => {
    const write = vi.fn();
    const merge = vi.fn(async (...args: [string, string, string]) => ({
      schemaVersion: 1,
      mode: "base-merge",
      state: "skipped-clean",
      nextAction: "continue-reconcile",
      expectedBase: args[1],
      expectedHead: args[2],
    }) as const);

    await handleBaseMerge({
      expectedBase: oid,
      expectedHead: headOid,
    }, undefined, {
      resolveRoot: () => "/repo",
      merge,
      write,
    });

    expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toMatchObject({
      state: "skipped-clean",
      expectedBase: oid,
      expectedHead: headOid,
    });
  });

  it("emits a schema-valid invalid-input refusal", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();

    await handleBaseMerge({ expectedBase: "HEAD", expectedHead: headOid }, undefined, {
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(BaseMergeResultSchema, result);
    expect(result).toMatchObject({
      state: "blocked",
      reason: "invalid-input",
      expectedBase: null,
      expectedHead: headOid,
      coordinates: { expectedBase: null, expectedHead: headOid, actualBase: null, actualHead: null },
      continuation: {
        kind: "remedy",
        remedy: { argv: ["arc", "base", "merge", "--help"] },
      },
    });
    expect(setExitCode).toHaveBeenCalledWith(64);
  });

  it("emits a typed refusal outside an ARC project without invoking merge", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();
    const merge = vi.fn();

    await handleBaseMerge({ expectedBase: oid, expectedHead: headOid }, undefined, {
      resolveRoot: () => null,
      merge,
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(BaseMergeResultSchema, result);
    expect(result).toMatchObject({
      state: "blocked",
      reason: "operational-failure",
      expectedBase: oid,
      expectedHead: headOid,
      detail: "Not inside an ARC project.",
      coordinates: { expectedBase: oid, expectedHead: headOid, actualBase: null, actualHead: null },
      continuation: { kind: "terminal-explanation" },
    });
    expect(merge).not.toHaveBeenCalled();
    expect(setExitCode).toHaveBeenCalledWith(1);
  });
});
