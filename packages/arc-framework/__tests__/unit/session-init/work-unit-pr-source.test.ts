/**
 * Unit tests for the `gh`-backed work-unit PR source — the mergeable-sharpening
 * tier's live PR adapter. Parses one `gh pr list --json` call into per-branch
 * disposition facts; a `gh` failure (missing / unauthenticated / unreachable)
 * propagates so the composer degrades to the presence tier.
 */

import { describe, it, expect, vi } from "vitest";

import { createGhWorkUnitPrSource } from "../../../src/lib/session-init/work-unit-pr-source.js";
import type { GitExec } from "../../../src/lib/git/exec.js";

interface FakePr {
  headRefName: string;
  state: string;
  reviewDecision: string | null | undefined;
  statusCheckRollup: unknown[];
}

const pr = (over: Partial<FakePr> = {}): FakePr => ({
  headRefName: "feat/widget",
  state: "OPEN",
  reviewDecision: "REVIEW_REQUIRED",
  statusCheckRollup: [],
  ...over,
});

/** Mock exec: `gh pr list` returns the supplied PRs as JSON; failRun rejects. */
function buildExec(options: { prs?: FakePr[]; failRun?: Error } = {}): GitExec {
  return vi.fn(async (cmd: string, args: string[]) => {
    if (cmd !== "gh") throw new Error(`unexpected command: ${cmd}`);
    if (args[0] === "pr" && args[1] === "list") {
      if (options.failRun !== undefined) throw options.failRun;
      return { stdout: JSON.stringify(options.prs ?? []), stderr: "" };
    }
    throw new Error(`unexpected gh ${args.join(" ")}`);
  });
}

const lastExecOptions = (exec: GitExec): { signal?: AbortSignal } | undefined =>
  (vi.mocked(exec).mock.calls.at(-1)?.[2]) as { signal?: AbortSignal } | undefined;

describe("createGhWorkUnitPrSource", () => {
  it("keeps merge readiness provisional when native review is approved", async () => {
    const source = createGhWorkUnitPrSource(buildExec({ prs: [pr({ reviewDecision: "APPROVED" })] }));

    const result = await source(["feat/widget"]);

    expect(result.get("feat/widget")).toEqual({
      merged: false,
      hasOpenPr: true,
      approved: true,
      changesRequested: false,
      checksFailed: false,
      mergeReadinessProvisional: true,
    });
  });

  it("maps a changes-requested PR to changesRequested facts", async () => {
    const source = createGhWorkUnitPrSource(
      buildExec({ prs: [pr({ reviewDecision: "CHANGES_REQUESTED" })] }),
    );

    expect((await source(["feat/widget"])).get("feat/widget")).toMatchObject({
      changesRequested: true,
      approved: false,
      mergeReadinessProvisional: false,
    });
  });

  it.each(["", null])("treats native review decision %j as clear without certifying required checks", async (reviewDecision) => {
    const source = createGhWorkUnitPrSource(
      buildExec({ prs: [pr({ reviewDecision, statusCheckRollup: [{ conclusion: "FAILURE" }, { state: "ERROR" }] })] }),
    );

    expect((await source(["feat/widget"])).get("feat/widget")).toMatchObject({
      approved: true,
      changesRequested: false,
      checksFailed: false,
      mergeReadinessProvisional: true,
    });
  });

  it.each([undefined, "UNRECOGNIZED"])("keeps readiness provisional when the review decision is %j", async (reviewDecision) => {
    const source = createGhWorkUnitPrSource(buildExec({ prs: [pr({ reviewDecision })] }));

    expect((await source(["feat/widget"])).get("feat/widget")).toMatchObject({
      approved: false,
      mergeReadinessProvisional: true,
    });
  });

  it("preserves an explicit host requirement for approval", async () => {
    const source = createGhWorkUnitPrSource(buildExec({ prs: [pr()] }));

    expect((await source(["feat/widget"])).get("feat/widget")).toMatchObject({
      approved: false,
      changesRequested: false,
      mergeReadinessProvisional: false,
    });
  });

  it("maps a merged PR to merged facts", async () => {
    const source = createGhWorkUnitPrSource(buildExec({ prs: [pr({ state: "MERGED" })] }));

    expect((await source(["feat/widget"])).get("feat/widget")).toMatchObject({
      merged: true,
      hasOpenPr: false,
    });
  });

  it("only returns facts for requested branches", async () => {
    const source = createGhWorkUnitPrSource(
      buildExec({ prs: [pr({ headRefName: "feat/widget" }), pr({ headRefName: "feat/other" })] }),
    );

    const result = await source(["feat/widget"]);

    expect([...result.keys()]).toEqual(["feat/widget"]);
  });

  it("does not invoke gh for an empty branch set", async () => {
    const exec = buildExec();
    const source = createGhWorkUnitPrSource(exec);

    expect((await source([])).size).toBe(0);
    expect(exec).not.toHaveBeenCalled();
  });

  it("propagates a gh failure so the composer can degrade to presence", async () => {
    const enoent = Object.assign(new Error("spawn gh ENOENT"), { code: "ENOENT" });
    const source = createGhWorkUnitPrSource(buildExec({ failRun: enoent }));

    await expect(source(["feat/widget"])).rejects.toThrow(/ENOENT/);
  });

  it("bounds the gh call with an abort signal so session-init is never blocked", async () => {
    const exec = buildExec({ prs: [pr()] });
    const source = createGhWorkUnitPrSource(exec);

    await source(["feat/widget"]);

    expect(lastExecOptions(exec)?.signal).toBeInstanceOf(AbortSignal);
  });

  it("scopes the list to the operator's own PRs so the result cap survives team scale", async () => {
    const exec = buildExec({ prs: [pr()] });
    const source = createGhWorkUnitPrSource(exec);

    await source(["feat/widget"]);

    const args = vi.mocked(exec).mock.calls.at(-1)?.[1] ?? [];
    expect(args).toContain("--author");
    expect(args[args.indexOf("--author") + 1]).toBe("@me");
  });
});
