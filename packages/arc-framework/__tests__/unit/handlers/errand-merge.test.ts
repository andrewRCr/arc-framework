/** Thin CLI boundary for exact-effect Errand merge requests. */

import { describe, expect, it } from "vitest";

import {
  ErrandMergeCommandResultSchema,
  formatErrandMergeResult,
  handleErrandMerge,
  type ErrandMergeHandlerDependencies,
} from "../../../src/handlers/errand-merge.js";
import { blockedBaseMergeResult } from "../../../src/scripts/base/merge.js";
import { closeStopDetail, keepErrandLanding } from "../../../src/handlers/errand-merge-close.js";
import { ErrandBaseReconcileInputSchema } from "../../../src/scripts/integration/errand-base-reconcile.js";
import { errandMergeOperationRefusal, ErrandMergeRequestSchema } from "../../../src/scripts/integration/errand-merge.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const request = ErrandMergeRequestSchema.parse({
  schemaVersion: 1,
  identity: {
    slug: "example",
    claimId: "1234567890abcdef1234567890abcdef",
    branch: "chore/example",
    generation: "errand-v1/example/1234567890abcdef1234567890abcdef",
  },
  approvedTarget: {
    repository: "owner/repo",
    pullRequest: 42,
    baseRef: "main",
    headRef: "chore/example",
    headSha: oid("c"),
  },
  lane: "reviewed",
  mergeMethod: { method: "merge", policyFingerprint: digest("d") },
});
const merged = {
  schemaVersion: 1 as const,
  mode: "errand-merge" as const,
  state: "merged" as const,
  nextAction: "complete" as const,
  identity: request.identity,
  approvedTarget: request.approvedTarget,
  lane: request.lane,
  providerMergeId: "merge-123",
};

function dependencies(): {
  readonly value: ErrandMergeHandlerDependencies;
  readonly output: string[];
  readonly exitCodes: number[];
} {
  const output: string[] = [];
  const exitCodes: number[] = [];
  return {
    output,
    exitCodes,
    value: {
      readText: async () => JSON.stringify(request),
      resolveRoot: () => "/repo",
      resolveIdentity: async () => "andrew",
      merge: async () => merged,
      reconcile: () => Promise.reject(new Error("unexpected base reconcile")),
    write: (text) => { output.push(text); },
      setExitCode: (code) => { exitCodes.push(code); },
    },
  };
}

describe("Errand merge handler", () => {
  it("passes valid JSON through the typed operation and preserves its result", async () => {
    const { value, output, exitCodes } = dependencies();

    await handleErrandMerge("example", "-", { json: true }, undefined, value);

    expect(output).toHaveLength(1);
    expect(JSON.parse(output[0] ?? "null") as unknown).toEqual(merged);
    expect(exitCodes).toEqual([0]);
  });

  it("takes the generation of a run beside the request and hands it on apart from it, and takes none as none", async () => {
    const taken: unknown[] = [], { value } = dependencies();
    for (const beside of [{ autonomyGeneration: "1a2b3c4d" }, {}]) {
      await handleErrandMerge("example", "-", { json: true }, undefined, { ...value, readText: async () => JSON.stringify({ ...request, ...beside }),
        merge: async (_root, _identity, asked, generation) => { taken.push([asked, generation]); return merged; } });
    }
    expect(taken).toEqual([[request, "1a2b3c4d"], [request, undefined]]);
  });

  it.each([
    [
      { ...request, identity: { ...request.identity, generation: `errand-v1/example/${"f".repeat(32)}` } },
      "Errand generation",
    ],
    [
      { ...request, approvedTarget: { ...request.approvedTarget, headRef: "chore/other" } },
      "Approved target",
    ],
    [{ ...request, lane: "native-auto-merge" }, 'expected "reviewed"'],
    [{ ...request, autonomyGeneration: 7 }, "expected string"],
  ])("returns a typed refusal for invalid exact request input", async (invalid, detail) => {
    const { value, output, exitCodes } = dependencies();
    const invalidDependencies = {
      ...value,
      readText: async () => JSON.stringify(invalid),
      merge: async () => { throw new Error("Invalid input reached the merge operation."); },
    };

    await handleErrandMerge("example", "-", { json: true }, undefined, invalidDependencies);

    expect(output).toHaveLength(1);
    expect(JSON.parse(output[0] ?? "null") as unknown).toMatchObject({
      state: "refused",
      nextAction: "stop",
      reason: "invalid-input",
      detail: expect.stringContaining(detail),
    });
    expect(exitCodes).toEqual([64]);
  });

  it("keeps a confirmed landing when only the command's reads fail to end, and no other result", async () => {
    const ending = { run: async <T>(action: () => Promise<T>): Promise<T> => {
      await action();
      throw new Error("The store location moved while the command was running.");
    } };
    await expect(keepErrandLanding(ending, async () => merged)).resolves.toBe(merged);
    await expect(keepErrandLanding(ending, async () => errandMergeOperationRefusal(request, "The host refused.")))
      .rejects.toThrow("The store location moved");
    await expect(keepErrandLanding(ending, () => Promise.reject(new Error("The merge failed first."))))
      .rejects.toThrow("The merge failed first.");
  });

  it("keeps what a stopped close left behind beside the error that stopped it, and once", () => {
    const stop = { operation: "errand-close" as const, subject: null, checkoutPath: null, generation: null };
    const failed = { ...stop, outcome: "error" as const, recommendedPromptText: "Inspect the ref, then retry. The folder is still there.",
      error: { code: "locus.errand-close.handler" as const, message: "cannot lock ref" } };
    expect(closeStopDetail(failed, "The folder is still there.")).toBe("cannot lock ref\nThe folder is still there.");
    expect(closeStopDetail(failed)).toBe("cannot lock ref");
    expect(closeStopDetail({ ...failed, error: { ...failed.error, message: "x".repeat(4_096) } }, "The folder is still there."))
      .toMatch(/^x{2048}\nThe folder is still there\.$/u);
    expect(closeStopDetail({ ...stop, outcome: "refused", reason: "not-found", recommendedPromptText: "No such Errand. The folder is still there." },
      "The folder is still there.")).toBe("No such Errand. The folder is still there.");
  });

  it("preserves adapter failure detail in the typed command result", async () => {
    const { value, output, exitCodes } = dependencies();
    const failingDependencies = {
      ...value,
      merge: async () => { throw new Error("The provider adapter returned malformed coordinates."); },
    };

    await handleErrandMerge("example", "-", { json: true }, undefined, failingDependencies);

    expect(output).toHaveLength(1);
    expect(JSON.parse(output[0] ?? "null") as unknown).toMatchObject({
      state: "operation-failed",
      nextAction: "retry",
      reason: "provider-operation-failed",
      detail: "The provider adapter returned malformed coordinates.",
    });
    expect(exitCodes).toEqual([1]);
  });

  const conflicted = { request, expectedBase: oid("b"), conflictedPaths: ["change.ts"], beforeApproval: true };
  const RECONCILES = [
    { kind: "reconcile-base", request, expectedBase: oid("b"), manual: false, beforeApproval: true,
      mergeAct: { schemaVersion: 1, errandAct: "merge", lane: "standard", frontlineActive: false, completedPasses: 0, attempts: [],
        standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
          rubricVersion: "standard-review/v1", rubricDigest: digest("e") },
        target: { repository: request.approvedTarget.repository, pullRequest: request.approvedTarget.pullRequest, headSha: oid("c") } },
      plan: { rule: "overlapping", movement: "overlapping" } },
    { kind: "reconcile-base", request, expectedBase: oid("b"), manual: true },
    { kind: "continue-conflict", ...conflicted },
    { kind: "after-conflict-push", ...conflicted, resolutionHead: oid("e") },
  ];
  const FAILURES: { name: string; detail: string; failing: Partial<ErrandMergeHandlerDependencies> }[] = [
    { name: "no project", detail: "Not inside an ARC project.", failing: { resolveRoot: () => null } },
    { name: "no identity", detail: "No ARC identity is configured.", failing: { resolveIdentity: async () => null } },
    { name: "an identity that cannot be read", detail: "The Git configuration is damaged.",
      failing: { resolveIdentity: () => Promise.reject(new Error("The Git configuration is damaged.")) } },
    { name: "an operation that fails", detail: "The store could not be opened.", failing: {
      merge: () => Promise.reject(new Error("The store could not be opened.")),
      reconcile: () => Promise.reject(new Error("The store could not be opened.")),
    } },
  ];

  it.each(FAILURES.flatMap(failure => RECONCILES.map(input => ({ ...failure, input, kind: input.kind }))))(
    "prints the same $kind again for $name, and never a request to merge the Errand", async ({ detail, failing, input }) => {
      const { value, output, exitCodes } = dependencies();
      const readText = async () => JSON.stringify(assertSchemaAccepts(ErrandBaseReconcileInputSchema, input));
      for (const json of [true, false]) await handleErrandMerge("example", "-", { json }, undefined, { ...value, ...failing, readText });

      const [result, reading] = output;
      expect(ErrandMergeCommandResultSchema.parse(JSON.parse(result ?? "null"))).toMatchObject({ mode: "base-merge", state: "blocked",
        nextAction: "stop", reason: "operational-failure", detail, expectedBase: oid("b"), expectedHead: oid("c"),
        continuation: { kind: "remedy", remedy: { argv: ["arc", "errand", "merge", "example", "-", "--json"], stdin: input } } });
      const run = /^Run: printf '%s\\n' '(?<stdin>.+)' \| arc errand merge example - --json$/mu.exec(reading ?? "");
      expect(JSON.parse(run?.groups?.stdin ?? "null")).toEqual(input);
      expect(exitCodes).toEqual([1, 1]);
    });

  it.each(FAILURES)("prints the same merge request again for $name", async ({ detail, failing }) => {
    const { value, output, exitCodes } = dependencies();
    await handleErrandMerge("example", "-", { json: true }, undefined, { ...value, ...failing });
    expect(JSON.parse(output[0] ?? "null")).toMatchObject({ mode: "errand-merge", state: "operation-failed", nextAction: "retry", detail,
      continuation: { kind: "remedy", remedy: { argv: ["arc", "errand", "merge", "example", "-", "--json"], stdin: request } } });
    expect(exitCodes).toEqual([1]);
  });

  it("prints the merged check note once in the reading and keeps it in JSON", () => {
    const note = "No check has reported for this head.";
    const result = { ...merged, note };
    expect(formatErrandMergeResult(result, false).text.split("\n").filter(line => line.startsWith("Note:"))).toEqual([`Note: ${note}`]);
    expect(JSON.parse(formatErrandMergeResult(result, true).text)).toMatchObject({ note });
  });

  it("names each queued entry that the merge's close finished, as the close does", () => {
    const close = { state: "closed" as const, outcome: "applied" as const, notice: "The folder remains.",
      finished: [{ inbox: "project" as const, id: "12345678" }, { inbox: "personal" as const, id: "87654321" }] };
    const reading = formatErrandMergeResult({ ...merged, close }, false);
    expect(reading).toMatchObject({ stream: "stdout", exitCode: 0 });
    expect(reading.text.split("\n")).toEqual(expect.arrayContaining(["The folder remains.",
      "Queued entry project:12345678 finished with this Errand.", "Queued entry personal:87654321 finished with this Errand."]));
    expect(JSON.parse(formatErrandMergeResult({ ...merged, close }, true).text)).toMatchObject({ close });
  });

  it("renders operation-authored detail, next action, and exact remedy argv", () => {
    const result = {
      ...merged,
      state: "operation-failed" as const,
      nextAction: "retry" as const,
      reason: "provider-operation-failed" as const,
      detail: "The provider was temporarily unavailable.",
      coordinates: { observedTarget: request.approvedTarget, observedBaseOid: oid("b") },
      continuation: {
        kind: "remedy" as const,
        remedy: {
          invariant: "The exact request remains retryable.",
          text: "Retry the exact request.",
          argv: ["arc", "errand", "merge", "example", "-", "--json"],
          stdin: request,
        },
      },
    };

    expect(formatErrandMergeResult(result, false)).toEqual({
      stream: "stderr",
      text: [
        "operation-failed: The provider was temporarily unavailable.",
        "Next: retry",
        `Run: printf '%s\\n' '${JSON.stringify(request)}' | arc errand merge example - --json`,
      ].join("\n"),
      exitCode: 1,
    });
  });

  it("ends with the whole ask of a stop that the command logged on the run, for a merge and for a base merge", () => {
    const breakOut = { entry: "1a2b3c4d", ask: "**merge-ready autonomy**\n\n**Question:** Shall the work go on?" };
    const ending = "\nThe run stopped, and its log holds the stop as 1a2b3c4d. Show the person all that follows, unchanged:\n\n**merge-ready autonomy**\n\n**Question:** Shall the work go on?";
    const blocked = { ...blockedBaseMergeResult({ reason: "operational-failure", detail: "It stopped.", expectedBase: oid("b"), expectedHead: oid("c") }), breakOut };
    for (const result of [blocked, { ...errandMergeOperationRefusal(request, "It stopped."), breakOut }]) {
      expect(formatErrandMergeResult(result, false).text.endsWith(ending)).toBe(true);
      expect(JSON.parse(formatErrandMergeResult(result, true).text)).toMatchObject({ breakOut });
    }
  });

  it("reads a base merge's stop first, with its JSON behind the flag", () => {
    const result = blockedBaseMergeResult({ reason: "invalid-input", detail: "The expected base is not an object ID.",
      expectedBase: null, expectedHead: oid("c") });

    expect(formatErrandMergeResult(result, false)).toEqual({ stream: "stderr", text: [
      "blocked: The expected base is not an object ID.", "Next: stop", "Remedy: Review command usage.", "Run: arc base merge --help",
    ].join("\n"), exitCode: 1 });
    const json = formatErrandMergeResult(result, true);
    expect({ ...json, text: JSON.parse(json.text) as unknown }).toEqual({ stream: "stdout", text: result, exitCode: 1 });
  });

  it("prints the exact check with its dependency reinstall instruction after an Errand base merge", () => {
    const result = { schemaVersion: 1, mode: "base-merge", state: "merged", nextAction: "run-quality-gates",
      expectedBase: oid("b"), expectedHead: oid("c"), actualHead: oid("d"),
      dependencyChange: { status: "changed", paths: ["package-lock.json"], detail: "Reinstall dependencies before checks." },
    } as const;
    const merged = { ...result, dependencyChange: { ...result.dependencyChange, paths: [...result.dependencyChange.paths] } };
    const json = formatErrandMergeResult(merged, true);
    expect(ErrandMergeCommandResultSchema.parse(JSON.parse(json.text)))
      .toMatchObject({ continuation: { argv: ["arc", "check", "new-head", "--from", oid("c")] } });
    const reading = formatErrandMergeResult(merged, false);
    expect(reading).toMatchObject({ stream: "stdout", exitCode: 0 });
    expect(reading.text).toContain("Reinstall dependencies");
    expect(reading.text).toContain(`Run: arc check new-head --from ${oid("c")}`);
  });

  it("preserves the optional local reader fact on a conflict retry in JSON and the reading", () => {
    const base = blockedBaseMergeResult({ reason: "operational-failure", detail: "Commit the approved resolution first.",
      expectedBase: oid("b"), expectedHead: oid("c") });
    const remedy = { invariant: "The exact conflict is in progress.", text: "Finish resolving it, then continue.",
      argv: ["arc", "errand", "merge", "example", "-", "--json"],
      stdin: { kind: "continue-conflict", request, expectedBase: oid("b"), conflictedPaths: ["change.ts"] },
      supply: [{ path: ["localCodeReaderUnavailable"], detail: "An optional fact where the local reader cannot run." }] };
    const result = { ...base, continuation: { kind: "remedy" as const, remedy } };
    expect(JSON.parse(formatErrandMergeResult(result, true).text)).toMatchObject({ continuation: { remedy } });
    expect(formatErrandMergeResult(result, false).text).toContain("localCodeReaderUnavailable: An optional fact");
  });
});
