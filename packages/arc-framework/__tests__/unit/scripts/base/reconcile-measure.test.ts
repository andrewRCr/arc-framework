/** A performed reconcile counts as overlapping only where the plan that called for it observed overlapping movement. */
import { describe, expect, it } from "vitest";
import { performedReconcile, skippedReconcile } from "../../../../src/scripts/base/reconcile-measure.js";

const oid = (character: string): string => character.repeat(40);
const endpoints = { base: oid("b"), head: oid("c"), mergedHead: oid("d") };

describe("the overlapping reconcile a reconcile result carries", () => {
  it("counts a reconcile the plan called for over overlapping movement, joined to its endpoints", () => {
    expect(performedReconcile("arc errand merge", endpoints, { rule: "overlapping", movement: "overlapping" })).toMatchObject({
      measure: "overlapping-reconcile", producer: "arc errand merge", event: "base merged into the head", units: "reconciles",
      status: "observed", value: 1, endpoints, plan: { rule: "overlapping", movement: "overlapping" },
    });
  });

  it("counts overlap under a currentness rule, and keeps a reconcile for currentness alone at zero", () => {
    expect(performedReconcile("arc errand merge", endpoints, { rule: "base-currentness-required", movement: "overlapping" }))
      .toMatchObject({ value: 1 });
    expect(performedReconcile("arc errand merge", endpoints, { rule: "base-currentness-required", movement: "disjoint" }))
      .toMatchObject({ value: 0, plan: { rule: "base-currentness-required", movement: "disjoint" } });
  });

  it("keeps a reconcile of an ambiguous merge base at zero, since no overlap was proved", () => {
    expect(performedReconcile("arc errand merge", endpoints, { rule: "ambiguous-merge-base", movement: "unknown" }))
      .toMatchObject({ value: 0 });
  });

  it("reports the count unavailable, with the endpoints, where the reconcile was not given its plan", () => {
    expect(performedReconcile("arc base merge", endpoints, undefined, "The reconcile names no plan.")).toMatchObject({
      producer: "arc base merge", status: "unavailable", reason: "The reconcile names no plan.", endpoints,
    });
  });

  it("names one identity for the same endpoints, whoever reports them", () => {
    const planned = performedReconcile("arc errand merge", endpoints, { rule: "overlapping", movement: "overlapping" });
    expect(performedReconcile("arc errand merge", endpoints, undefined, "lost").identity).toBe(planned.identity);
    expect(performedReconcile("arc errand merge", { ...endpoints, mergedHead: oid("e") },
      { rule: "overlapping", movement: "overlapping" }).identity).not.toBe(planned.identity);
  });

  it("counts zero where the head already held the base and nothing was merged", () => {
    expect(skippedReconcile("arc base merge", oid("b"), oid("c"))).toMatchObject({
      status: "observed", value: 0, endpoints: { base: oid("b"), head: oid("c"), mergedHead: null }, plan: null,
    });
  });
});
