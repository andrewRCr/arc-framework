import { setImmediate } from "node:timers/promises";
import { describe, expect, it } from "vitest";

import { HostMergeReadingSchema } from "../../../../../../src/scripts/review-gate/host-merge-verdict.js";
import { createGhHostMergeVerdictPort } from "../../../../../../src/scripts/review-gate/hosts/github/host-merge-verdict.js";
import {
  HostedProcessError,
  type HostedProcessRunner,
} from "../../../../../../src/scripts/review-gate/hosted/gh-process.js";

const target = { repository: "owner/repo", pullRequest: 42, headSha: "a".repeat(40), baseRef: "main" };
const signal = new AbortController().signal;

const pull = {
  number: target.pullRequest,
  head: { sha: target.headSha },
  base: { ref: target.baseRef },
  mergeable_state: "clean",
  draft: false,
  rebaseable: true as boolean | null,
};

const facts = { state: "read", draft: false, rebaseable: true, baseRef: target.baseRef } as const;

function github(read: () => unknown): HostedProcessRunner {
  return {
    async run([command, path, ...options]) {
      if (command !== "api" || path !== "repos/owner/repo/pulls/42" || options.length !== 0) {
        throw new Error("Unexpected GitHub request.");
      }
      return { stdout: JSON.stringify(read()), stderr: "" };
    },
  };
}

describe("GitHub host merge verdict port", () => {
  it.each([
    ["clean", "allowed"],
    ["unstable", "allowed"],
    ["has_hooks", "allowed"],
    ["blocked", "held"],
    ["behind", "behind"],
    ["dirty", "conflicted"],
  ] as const)("maps %s to %s with the observed merge facts", async (mergeable_state, verdict) => {
    const port = createGhHostMergeVerdictPort(github(() => ({ ...pull, mergeable_state })));
    const reading = await port.read(target, signal);
    expect(HostMergeReadingSchema.parse(reading)).toEqual({ ...facts, verdict });
  });

  it.each(["draft", "future_state"])("preserves %s as the unrecognized host value", async (mergeable_state) => {
    const port = createGhHostMergeVerdictPort(github(() => ({
      ...pull, mergeable_state, draft: true, rebaseable: false,
    })));
    await expect(port.read(target, signal)).resolves.toEqual({
      ...facts, verdict: "unrecognized", hostValue: mergeable_state, draft: true, rebaseable: false,
    });
  });

  it.each([true, false, null])("carries a draft and rebaseability %s on an allowed verdict", async (rebaseable) => {
    const port = createGhHostMergeVerdictPort(github(() => ({ ...pull, draft: true, rebaseable })));
    await expect(port.read(target, signal)).resolves.toEqual({ ...facts, verdict: "allowed", draft: true, rebaseable });
  });

  describe("unavailable readings", () => {
    const unavailable = { state: "read", verdict: "pending", draft: null, rebaseable: null, baseRef: null };

    it("returns a pending verdict when the request fails", async () => {
      const port = createGhHostMergeVerdictPort(github(() => {
        throw new HostedProcessError("Not Found", "", 1, 404);
      }));

      await expect(port.read(target, signal)).resolves.toEqual({
        ...unavailable, detail: expect.stringContaining("HTTP 404"),
      });
    });

    it("retries a transient server failure through the read runner", async () => {
      let overloaded = true;
      const port = createGhHostMergeVerdictPort(github(() => {
        if (!overloaded) return pull;
        overloaded = false;
        throw new HostedProcessError("Service Unavailable", "", 1, 503);
      }));

      await expect(port.read(target, signal)).resolves.toEqual({ ...facts, verdict: "allowed" });
    });

    it("returns a pending verdict on malformed JSON", async () => {
      const port = createGhHostMergeVerdictPort({ run: async () => ({ stdout: "{", stderr: "" }) });
      await expect(port.read(target, signal)).resolves.toEqual({
        ...unavailable, detail: expect.stringMatching(/JSON/u),
      });
    });

    it.each(["number", "head", "base", "mergeable_state", "draft", "rebaseable"] as const)(
      "returns a pending verdict when %s is missing",
      async (field) => {
        const port = createGhHostMergeVerdictPort(github(() => ({ ...pull, [field]: undefined })));
        await expect(port.read(target, signal)).resolves.toEqual({
          ...unavailable, detail: expect.stringMatching(/incomplete/iu),
        });
      },
    );
  });

  describe("target identity", () => {
    it.each([
      ["change-request", { ...pull, number: 43 }],
      ["head", { ...pull, head: { sha: "b".repeat(40) } }],
      ["base-ref", { ...pull, base: { ref: "release" } }],
    ] as const)("reports a %s mismatch and the coordinates it read", async (difference, actual) => {
      const port = createGhHostMergeVerdictPort(github(() => actual));
      await expect(port.read(target, signal)).resolves.toEqual({
        state: "target-mismatch",
        difference,
        actual: { pullRequest: actual.number, headSha: actual.head.sha, baseRef: actual.base.ref },
      });
    });

    it("reports the base branch when the caller supplies no base to compare", async () => {
      const port = createGhHostMergeVerdictPort(github(() => ({ ...pull, base: { ref: "release" } })));
      const { repository, pullRequest, headSha } = target;
      await expect(port.read({ repository, pullRequest, headSha }, signal)).resolves.toEqual({
        ...facts, verdict: "allowed", baseRef: "release",
      });
    });
  });

  describe("mergeability recomputation", () => {
    const computing = { ...pull, mergeable_state: "unknown", draft: true, rebaseable: null };

    it("finds the verdict when GitHub finishes computing on the third read", async () => {
      let reads = 0;
      let elapsed = 0;
      const port = createGhHostMergeVerdictPort(github(() => {
        reads += 1;
        return reads === 3 && elapsed === 4_000 ? pull : computing;
      }), { wait: async (ms) => { elapsed += ms; } });

      await expect(port.read(target, signal)).resolves.toEqual({ ...facts, verdict: "allowed" });
    });

    it("returns the pending verdict with its observed facts after three reads and two pauses", async () => {
      let reads = 0;
      let elapsed = 0;
      const port = createGhHostMergeVerdictPort(github(() => {
        reads += 1;
        return reads <= 3 ? computing : pull;
      }), { wait: async (ms) => { elapsed += ms; } });

      await expect(port.read(target, signal)).resolves.toEqual({
        ...facts, verdict: "pending", draft: true, rebaseable: null, detail: expect.stringMatching(/computing/iu),
      });
      expect(elapsed).toBe(4_000);
    });

    it("rejects on abort during the recomputation pause", async () => {
      const controller = new AbortController();
      const port = createGhHostMergeVerdictPort(github(() => computing));
      const result = port.read(target, controller.signal).catch((error: unknown) => error);
      await setImmediate();
      controller.abort();
      await expect(result).resolves.toMatchObject({ name: "AbortError" });
    });
  });
});
