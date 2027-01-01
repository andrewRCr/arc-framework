/** Integration procedure CLI adapter behavior. */

import { describe, expect, it, onTestFinished, vi } from "vitest";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";
import { runWithResultOutput } from "../../../src/lib/result-output-scope.js";
import { approvedUnit, checkpointHandle } from "../../helpers/approved-merge.js";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";
import {
  checkpointRemedy,
  IntegrationCheckpointResultSchema,
} from "../../../src/scripts/integration/checkpoint.js";
import { IntegrationMergeResultSchema } from "../../../src/scripts/integration/merge.js";

import {
  handleIntegrationCheckpoint,
  handleIntegrationMerge,
} from "../../../src/handlers/integration.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;

describe("integration checkpoint handler", () => {
  it("emits the checkpoint reducer's typed verdict", async () => {
    const write = vi.fn();
    await handleIntegrationCheckpoint("example", {}, undefined, {
      checkpoint: async () => ({
        schemaVersion: 1,
        mode: "integrate-checkpoint",
        workUnit: SlugSchema.parse("example"),
        state: "blocked",
        nextAction: "stop",
        reason: "candidate-missing",
        detail: "A managed Candidate attestation is required before checkpoint composition.",
        coordinates: { observedBaseOid: null, observedHeadOid: null },
        remedy: checkpointRemedy("candidate-missing", "example"),
        payload: { workUnit: SlugSchema.parse("example") },
      }),
      write,
    });

    expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toMatchObject({
      mode: "integrate-checkpoint",
      workUnit: SlugSchema.parse("example"),
      state: "blocked",
      reason: "candidate-missing",
    });
  });

  it("emits a schema-valid typed refusal for invalid input", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();

    await handleIntegrationCheckpoint("Bad name", {}, undefined, { write, setExitCode });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationCheckpointResultSchema, result);
    expect(result).toMatchObject({
      workUnit: null,
      state: "blocked",
      reason: "invalid-input",
      remedy: { argv: ["arc", "integrate", "checkpoint", "--help"] },
    });
    expect(setExitCode).toHaveBeenCalledWith(64);
  });

  it("turns dependency throws into typed refusals", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();

    await handleIntegrationCheckpoint("example", {}, undefined, {
      checkpoint: async () => { throw new Error("checkpoint store malformed"); },
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationCheckpointResultSchema, result);
    expect(result).toMatchObject({
      workUnit: SlugSchema.parse("example"),
      state: "blocked",
      reason: "composition-unavailable",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] },
    });
    expect(setExitCode).toHaveBeenCalledWith(1);
  });

  it("normalizes an empty dependency error into a schema-valid refusal", async () => {
    const write = vi.fn();
    await handleIntegrationCheckpoint("example", {}, undefined, {
      checkpoint: async () => { throw new Error(); },
      write,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationCheckpointResultSchema, result);
    expect(result.payload.detail).toBe("The integration operation failed without diagnostic detail.");
  });

  it("bounds and normalizes checkpoint dependency diagnostics", async () => {
    const write = vi.fn();
    await handleIntegrationCheckpoint("example", {}, undefined, {
      checkpoint: async () => { throw new Error(`  provider\n${"x".repeat(5_000)}  `); },
      write,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationCheckpointResultSchema, result);
    expect(result.detail).toHaveLength(4_096);
    expect(result.detail).not.toContain("\n");
    expect(result.payload.detail).toBe(result.detail);
  });

  it("emits a typed refusal outside an ARC project without invoking checkpoint", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();
    const checkpoint = vi.fn();
    await handleIntegrationCheckpoint("example", {}, undefined, {
      resolveRoot: () => null,
      checkpoint,
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationCheckpointResultSchema, result);
    expect(result).toMatchObject({ state: "blocked", reason: "composition-unavailable" });
    expect(checkpoint).not.toHaveBeenCalled();
    expect(setExitCode).toHaveBeenCalledWith(1);
  });
});

describe("integration merge handler", () => {
  it("emits the merge reducer's typed verdict", async () => {
    const write = vi.fn();
    const checkpoint = `checkpoint-v1:${oid("a")}:${digest("b")}`;
    await handleIntegrationMerge("example", { checkpoint }, undefined, {
      merge: async () => ({
        schemaVersion: 1,
        mode: "integrate-merge",
        workUnit: SlugSchema.parse("example"),
        state: "merged",
        nextAction: "complete",
        payload: {
          approvedHead: oid("a"),
          pullRequest: 42,
          target: {
            repository: "owner/repo",
            pullRequest: 42,
            baseRef: "main",
            headRef: "feat/example",
            headSha: oid("a"),
          },
          providerMergeId: oid("d"),
          landingLink: { state: "not-applicable" },
        },
      }),
      write,
    });

    expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toMatchObject({
      mode: "integrate-merge",
      workUnit: SlugSchema.parse("example"),
      state: "merged",
      payload: { approvedHead: oid("a"), pullRequest: 42, providerMergeId: oid("d"), landingLink: { state: "not-applicable" } },
    });
  });

  it("prints the merged check note once in the reading and under payload in JSON", async () => {
    const landed = await approvedUnit().merge();
    if (landed.state !== "merged") throw new Error("Expected a merged unit");
    const note = "No check has reported for this head.";
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    onTestFinished(() => { write.mockRestore(); });
    const merge = async () => ({ ...landed, payload: { ...landed.payload, note } });
    const run = (format: "reading" | "json") => runWithResultOutput(format, () =>
      handleIntegrationMerge("example", { checkpoint: checkpointHandle }, undefined, { merge }));
    await run("reading");
    expect(String(write.mock.calls[0]?.[0]).split("\n").filter(line => line.startsWith("Note:"))).toEqual([`Note: ${note}`]);
    await run("json");
    expect(JSON.parse(String(write.mock.calls[1]?.[0]))).toMatchObject({ payload: { note } });
  });

  it("emits a schema-valid typed refusal for invalid input", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();

    await handleIntegrationMerge("Bad name", { checkpoint: "bad" }, undefined, {
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationMergeResultSchema, result);
    expect(result).toMatchObject({
      workUnit: null,
      state: "blocked",
      reason: "invalid-input",
      remedy: { argv: ["arc", "integrate", "merge", "--help"] },
    });
    expect(setExitCode).toHaveBeenCalledWith(64);
  });

  it("turns checkpoint-store throws into typed refusals", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();
    const checkpoint = `checkpoint-v1:${oid("a")}:${digest("b")}`;

    await handleIntegrationMerge("example", { checkpoint }, undefined, {
      merge: async () => { throw new Error("checkpoint record mismatched"); },
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationMergeResultSchema, result);
    expect(result).toMatchObject({
      workUnit: SlugSchema.parse("example"),
      state: "blocked",
      reason: "operation-failed",
      remedy: { argv: ["arc", "integrate", "checkpoint", "example"] },
    });
    expect(setExitCode).toHaveBeenCalledWith(1);
  });

  it("normalizes an empty merge error into a schema-valid refusal", async () => {
    const write = vi.fn();
    const checkpoint = `checkpoint-v1:${oid("a")}:${digest("b")}`;
    await handleIntegrationMerge("example", { checkpoint }, undefined, {
      merge: async () => { throw new Error(); },
      write,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationMergeResultSchema, result);
    expect(result.payload.detail).toBe("The integration operation failed without diagnostic detail.");
  });

  it("bounds and normalizes merge dependency diagnostics", async () => {
    const write = vi.fn();
    const checkpoint = `checkpoint-v1:${oid("a")}:${digest("b")}`;
    await handleIntegrationMerge("example", { checkpoint }, undefined, {
      merge: async () => { throw new Error(`  provider\n${"x".repeat(5_000)}  `); },
      write,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationMergeResultSchema, result);
    expect(result.detail).toHaveLength(4_096);
    expect(result.detail).not.toContain("\n");
    expect(result.payload.detail).toBe(result.detail);
  });

  it("emits a typed refusal outside an ARC project without invoking merge", async () => {
    const write = vi.fn();
    const setExitCode = vi.fn();
    const merge = vi.fn();
    const checkpoint = `checkpoint-v1:${oid("a")}:${digest("b")}`;
    await handleIntegrationMerge("example", { checkpoint }, undefined, {
      resolveRoot: () => null,
      merge,
      write,
      setExitCode,
    });

    const result = JSON.parse(String(write.mock.calls[0]?.[0]));
    assertSchemaAccepts(IntegrationMergeResultSchema, result);
    expect(result).toMatchObject({ state: "blocked", reason: "operation-failed" });
    expect(merge).not.toHaveBeenCalled();
    expect(setExitCode).toHaveBeenCalledWith(1);
  });
});
