import { describe, expect, it } from "vitest";

import {
  decideHostMerge,
  HostMergeReadingSchema,
  HostMergeVerdictSchema,
  type HostMergeReading,
} from "../../../../src/scripts/review-gate/host-merge-verdict.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

const facts = { state: "read", draft: false, rebaseable: true, baseRef: "main" } as const;
const allowed = { ...facts, verdict: "allowed" } as const;
const pending = { ...facts, verdict: "pending", detail: "The host is still computing." } as const;
const unrecognized = { ...facts, verdict: "unrecognized", hostValue: "new-host-state" } as const;
const stop = (reason: string, detail: string | RegExp) => ({
  decision: "stop",
  reason,
  detail: typeof detail === "string" ? expect.stringContaining(detail) : expect.stringMatching(detail),
});
const retry = (detail: string | RegExp) => ({
  decision: "retry",
  reason: "host-pending",
  detail: typeof detail === "string" ? expect.stringContaining(detail) : expect.stringMatching(detail),
});

describe("host merge reading schema", () => {
  it("accepts the verdict vocabulary and refuses an unfamiliar value", () => {
    expect(HostMergeVerdictSchema.options).toEqual([
      "allowed", "held", "behind", "conflicted", "pending", "unrecognized",
    ]);
    assertSchemaRefuses(HostMergeVerdictSchema, "new-host-state");
  });

  it.each([
    ["an allowed verdict with a host value", { ...allowed, hostValue: "new-host-state" }, allowed],
    ["an allowed verdict without draft evidence", { ...allowed, draft: null }, allowed],
    ["an allowed verdict without a base ref", { ...allowed, baseRef: null }, allowed],
    ["a pending verdict without detail", { ...pending, detail: undefined }, pending],
    ["an unrecognized verdict without its host value", { ...unrecognized, hostValue: undefined }, unrecognized],
  ] as const)("refuses %s", (_name, invalid, valid) => {
    assertSchemaRefuses(HostMergeReadingSchema, invalid);
    assertSchemaAccepts(HostMergeReadingSchema, valid);
  });
});

describe("decideHostMerge", () => {
  const input = { mergeLock: "none", method: "merge", headContainsBase: false } as const;
  it.each([
    [allowed, { decision: "proceed" }],
    [{ ...facts, verdict: "held" }, { decision: "explain" }],
    [{ ...facts, verdict: "behind" }, { decision: "reconcile" }],
    [{ ...facts, verdict: "conflicted" }, retry(/conflict/iu)],
    [pending, retry(pending.detail)],
    [unrecognized, stop("host-state-unrecognized", unrecognized.hostValue)],
  ] satisfies [Extract<HostMergeReading, { state: "read" }>, unknown][])(
    "decides from a $verdict verdict",
    (reading, decision) => {
      expect(decideHostMerge({ ...input, reading })).toEqual(decision);
    },
  );

  it("stops on a draft before considering rebase or permission from the host", () => {
    const reading = { ...allowed, draft: true, rebaseable: false };
    expect(decideHostMerge({ ...input, method: "rebase", reading }))
      .toEqual(stop("pull-request-draft", /draft/iu));
  });

  it("allows a draft when ARC holds the draft lock and the host allows the merge", () => {
    expect(decideHostMerge({ ...input, mergeLock: "draft", reading: { ...allowed, draft: true } }))
      .toEqual({ decision: "proceed" });
  });

  it.each([allowed, pending])("stops an unavailable rebase with a $verdict verdict", (reading) => {
    expect(decideHostMerge({ ...input, method: "rebase", reading: { ...reading, rebaseable: false } }))
      .toEqual(stop("rebase-unavailable", /rebase/iu));
  });

  it("allows an available rebase with an allowed verdict", () => {
    expect(decideHostMerge({ ...input, method: "rebase", reading: allowed }))
      .toEqual({ decision: "proceed" });
  });

  it("retries an allowed rebase when the host has yet to compute it", () => {
    expect(decideHostMerge({ ...input, method: "rebase", reading: { ...allowed, rebaseable: null } }))
      .toEqual(retry(/rebase/iu));
  });

  it.each([
    [{ ...facts, verdict: "held" }, { decision: "explain" }],
    [{ ...facts, verdict: "behind" }, { decision: "reconcile" }],
    [{ ...facts, verdict: "conflicted" }, retry(/conflict/iu)],
    [pending, retry(pending.detail)],
    [unrecognized, stop("host-state-unrecognized", unrecognized.hostValue)],
  ] satisfies [Extract<HostMergeReading, { state: "read" }>, unknown][])(
    "keeps the $verdict decision while the host computes rebaseability",
    (reading, decision) => {
      expect(decideHostMerge({ ...input, method: "rebase", reading: { ...reading, rebaseable: null } }))
        .toEqual(decision);
    },
  );

  it.each(["merge", "squash", null] as const)("ignores the host's rebase answer for method %s", (method) => {
    for (const rebaseable of [false, null]) {
      expect(decideHostMerge({ ...input, method, reading: { ...allowed, rebaseable } }))
        .toEqual({ decision: "proceed" });
    }
  });

  it("retries a behind verdict if Git shows the head already contains the base", () => {
    expect(decideHostMerge({ ...input, headContainsBase: true, reading: { ...facts, verdict: "behind" } }))
      .toEqual(retry(/base/iu));
  });

  it("reconciles a behind verdict if head containment is unknown", () => {
    expect(decideHostMerge({ ...input, headContainsBase: null, reading: { ...facts, verdict: "behind" } }))
      .toEqual({ decision: "reconcile" });
  });
});
